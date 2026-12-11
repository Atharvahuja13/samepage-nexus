"""Build an offline Nexus case from trusted Python smoke-test calls.

The recorder imports and executes only code from the reviewer's environment.
Capture argument names and the immediate caller, never argument values.
"""
import argparse
from contextlib import ExitStack, redirect_stdout
from functools import wraps
from hashlib import sha256
import importlib
import inspect
import json
import os
from pathlib import Path
import re
import sys
from threading import Lock

FORMAT = "nexus-python-call-trace/v1"
ID = re.compile(r"[a-zA-Z0-9_.-]{1,48}\Z")
MODULE = re.compile(r"[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_][A-Za-z_0-9]*)*\Z")
SYMBOL = re.compile(MODULE.pattern.removesuffix("\\Z")+":"+MODULE.pattern)
KEYWORD = {inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.KEYWORD_ONLY}


def digest(value):
    return sha256(json.dumps(value, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


def read(path):
    with Path(path).open("rb") as stream:
        data = stream.read(256 * 1024 + 1)
    if len(data) > 256 * 1024:
        raise ValueError("Input exceeds 256 KiB")
    return json.loads(data)


def resolve(name):
    if not isinstance(name, str) or not SYMBOL.fullmatch(name):
        raise ValueError("Use module:object or module:Class.method")
    module, path = name.split(":")
    parent = importlib.import_module(module)
    parts = path.split(".")
    for part in parts[:-1]:
        parent = getattr(parent, part)
    attr = parts[-1]
    return parent, attr


def manifest(path):
    data = read(path)
    if not isinstance(data, dict):
        raise ValueError("Invalid manifest")
    title, symbols, flows = (data.get(x) for x in ("change", "symbols", "workflows"))
    if not isinstance(title, str) or not title.strip() or len(title) > 180:
        raise ValueError("Provide a short change name")
    if (not isinstance(symbols, list) or not 1 <= len(symbols) <= 8
            or any(not isinstance(s, str) or len(s) > 120 or not SYMBOL.fullmatch(s) for s in symbols)
            or len(set(symbols)) != len(symbols)):
        raise ValueError("Choose 1–8 distinct functions or methods")
    if not isinstance(flows, list) or not 1 <= len(flows) <= 16:
        raise ValueError("Choose 1–16 workflows")
    ids = set()
    for f in flows:
        if not isinstance(f, dict) or set(f) != {"id", "title"}:
            raise ValueError("Workflow fields must be id and title")
        if (not isinstance(f["id"], str) or not ID.fullmatch(f["id"]) or f["id"] in ids
                or f["id"].startswith("trace-") or not isinstance(f["title"], str)
                or not f["title"].strip() or len(f["title"]) > 120):
            raise ValueError("Invalid or duplicate workflow")
        ids.add(f["id"])
    return {"change": title, "symbols": symbols, "workflows": flows}


def find_symbols(names):
    entries = {}
    seen = set()
    for name in names:
        parent, attr = resolve(name)
        fn = inspect.getattr_static(parent, attr)
        # Avoid changing the meaning of a classmethod, property or C descriptor.
        if (not inspect.isfunction(fn) or attr not in vars(parent)
                or inspect.isgeneratorfunction(fn) or inspect.isasyncgenfunction(fn)):
            raise ValueError("Watch a Python function or a directly defined instance method: " + name)
        if (id(parent),attr) in seen:
            raise ValueError("Remove aliases pointing to the same callable: " + name)
        seen.add((id(parent),attr))
        entries[name] = parent, attr, fn, inspect.signature(fn)
    return entries


def signing(action):
    return {name: {"accepted": sorted(x.name for x in sig.parameters.values() if x.kind in KEYWORD),
                   "wildcard": any(x.kind == inspect.Parameter.VAR_KEYWORD for x in sig.parameters.values())}
            for name, (_, _, _, sig) in action.items()}


def no_network(event, _args):
    if event in {"socket.connect", "socket.getaddrinfo"}:
        raise RuntimeError("Network use is not allowed by this recorder.")


def sanitized(frame):
    raw_module = str(frame.f_globals.get("__name__", "unknown"))
    raw_name = str(frame.f_code.co_name)
    module = raw_module if MODULE.fullmatch(raw_module) else "unknown"
    name = raw_name if raw_name.isidentifier() else "anonymous"
    return f"{module}.{name}:{frame.f_lineno}"[:135]


def wrap(fn, symbol, pending, serial):
    def observe(kwargs, caller):
        context = sanitized(caller)
        with serial:
            for key in sorted(kwargs):
                if key.isidentifier() and len(key) <= 64:
                    pending.add((symbol, key, context))
            # A positional-only call still establishes reachability, not keyword usage.
            pending.add((symbol, "", context))
    if inspect.iscoroutinefunction(fn):
        @wraps(fn)
        async def recorded_async(*args, **kwargs):
            observe(kwargs, sys._getframe(1))
            return await fn(*args, **kwargs)
        return recorded_async
    @wraps(fn)
    def recorded(*args, **kwargs):
        observe(kwargs, sys._getframe(1))
        return fn(*args, **kwargs)
    return recorded


def capture(data, runner_name):
    sys.addaudithook(no_network)
    for k in list(os.environ):
        if k.upper().endswith("_PROXY"):
            os.environ.pop(k, None)
    parent, attr = resolve(runner_name)
    runner = getattr(parent, attr)
    action = find_symbols(data["symbols"])
    evidence = {}
    for flow in data["workflows"]:
        pending = set()
        serial = Lock()
        with ExitStack() as exits:
            for name, (obj, attribute, old, _) in action.items():
                setattr(obj, attribute, wrap(old, name, pending, serial))
                exits.callback(setattr, obj, attribute, old)
            # Do not serialize user printouts or exception strings.
            try:
                runner(flow["id"])
                status = "observed" if pending else "no-monitored-call"
            except Exception:
                status = "probe-failed"
        if len(pending) > 120:
            raise ValueError("Probe exceeded trace size; narrow the case")
        evidence[flow["id"]] = {"status": status, "calls": [list(x) for x in sorted(pending)] if status == "observed" else []}
    return {"format": FORMAT, "manifestSha256": digest(data), "signatures": signing(action), "observations": evidence}


def signature_record(data):
    return {"format": FORMAT, "manifestSha256": digest(data), "signatures": signing(find_symbols(data["symbols"]))}


def build(data, old, new):
    if any(r.get("format") != FORMAT or r.get("manifestSha256") != digest(data) for r in (old, new)):
        raise ValueError("Capture and signatures must match this exact manifest")
    if any(set(r["signatures"]) != set(data["symbols"]) for r in (old, new)):
        raise ValueError("Unexpected monitored symbols")
    changed = {}
    for name in data["symbols"]:
        before, after = [r["signatures"][name] for r in (old, new)]
        if after["wildcard"]:
            continue  # We cannot prove a **kwargs handler rejects a removed explicit name.
        for key in sorted(set(before["accepted"]) - set(after["accepted"])):
            label = name.split(":",1)[1] + "." + key
            changed[name, key] = label if len(label) <= 40 and label not in changed.values() else "feature-" + digest([name,key])[:16]
    if not changed:
        raise ValueError("No definite keyword removals in the monitored signatures")
    if len(changed) > 16:
        raise ValueError("Too many removed keywords for one case; narrow the manifest")
    root = "trace-target"
    other = "trace-observed-other"
    nodes = [{"id": root, "title": "Proposed API signature change"}, *data["workflows"]]
    edges = []
    removed = set()
    observed = set()
    summary = {}
    evidence = old["observations"]
    if set(evidence) != {f["id"] for f in data["workflows"]}:
        raise ValueError("Capture must include every workflow")
    for flow in data["workflows"]:
        fid = flow["id"]
        rec = evidence[fid]
        status = rec["status"]
        if status not in {"observed", "no-monitored-call", "probe-failed"}:
            raise ValueError("Invalid observation state")
        uses = {}
        for name, key, caller in rec["calls"] if status=="observed" else []:
            if name not in data["symbols"] or not isinstance(key, str) or (key and not key.isidentifier()):
                raise ValueError("Invalid call observation")
            if not isinstance(caller, str) or not re.fullmatch(r"[a-zA-Z0-9_.]+:[0-9]+", caller):
                raise ValueError("Invalid caller metadata")
            k = name, key
            if k in changed:
                uses.setdefault(k, caller)
        for k, caller in sorted(uses.items()):
            alias = changed[k]
            part = "trace-" + alias
            if k not in removed:
                nodes.append({"id": part, "title": f"{k[0]}({k[1]}=…)"[:120]})
                edges.append({"from": part, "to": root, "feature": alias,
                              "source": f"Old signature accepted {k[1]}; target signature does not and has no **kwargs."})
                removed.add(k)
            edges.append({"from": fid, "to": part,
                          "source": f"Observed keyword name at old-version call from {caller}."})
        if status == "observed" and rec["calls"] and not uses:
            if other not in observed:
                nodes.append({"id": other, "title": "Other observed calls; no removed keyword observed"})
                edges.append({"from": other, "to": root,
                              "source": "Captured calls used no removed name in the monitored signatures."})
                observed.add(other)
            caller = rec["calls"][0][2]
            edges.append({"from": fid, "to": other, "source": f"Old-version call observed from {caller}."})
        summary[fid] = {"status": status, "matched": [f"{name}:{key}" for name,key in sorted(uses)]}
    if len(nodes) > 30 or len(edges) > 65:
        raise ValueError("Too many observed paths for one case; narrow the manifest")
    proof = digest([old["signatures"],new["signatures"]])[:12]
    case = {"format": "nexus-retest/v2", "change": data["change"][:155]+" · signatures "+proof, "target": root,
            "changedFeatures": sorted(changed.values()), "nodes": nodes, "edges": edges}
    return {"case": case, "observations": summary, "removed": [list(k) for k in changed]}


def cli():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("capture", "signatures", "case"))
    parser.add_argument("manifest")
    parser.add_argument("--runner")
    parser.add_argument("--baseline")
    parser.add_argument("--target")
    parser.add_argument("--include-observations", action="store_true")
    args = parser.parse_args()
    # Library/probe stdout can contain project data. Never include it in the export.
    with open(os.devnull,"w") as sink, redirect_stdout(sink):
        data = manifest(args.manifest)
        if args.mode == "capture":
            if not args.runner:
                parser.error("capture requires --runner module:function")
            result = capture(data, args.runner)
        elif args.mode == "signatures":
            result = signature_record(data)
        else:
            if not args.baseline or not args.target:
                parser.error("case requires --baseline and --target")
            result = build(data, read(args.baseline), read(args.target))
            if not args.include_observations:
                result = result["case"]
    print(json.dumps(result, indent=2, sort_keys=True, ensure_ascii=True))


if __name__ == "__main__":
    cli()
