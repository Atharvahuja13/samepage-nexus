# Capture a real retest case without drawing edges

The reusable Python collector watches configured callables while **your trusted smoke tests** run on the old version. It retains only caller module/function/line, callable names and keyword names. It compares signatures inspected in two isolated versions and builds a scoped Nexus case. The browser runs Relate on that case; it neither runs Python nor sees parameter values. The captured topology is deliberately small: workflow → observed API capability → change. It is not a full call graph or static import analysis.

## Measured replays

| Upgrade | Smoke checks | Actual failures | Captured method | Flag every observed workflow | Prior warnings |
|---|---:|---:|---|---|---|
| HTTPX 0.27.2 → 0.28.0 | 10 | 6 | 6 caught, 0 extra | 6 caught, 4 extra | 4 caught, 0 extra |
| scikit-learn 1.3.2 → 1.4.2 | 7 | 3 | 3 caught, 0 extra | 3 caught, 3 extra | 3 caught, 0 extra |

This replaces all previously hand-mapped edges for the captured examples. Both cases use real installed libraries and selected local smoke tests; neither is blind or independently run by a team. Probe logic contains both known breakages and different paths in the same application/library. Warnings and captured scopes tie on the second case. The scaling control passes when independently measured but remains **unclassified** because the collector was not watching it.

HTTPX's primary [0.28.0 release notes](https://github.com/encode/httpx/releases/tag/0.28.0) document the constructor removals. Scikit-learn documents the [OneHotEncoder signature](https://scikit-learn.org/1.4/modules/generated/sklearn.preprocessing.OneHotEncoder.html) and [BaggingClassifier signature](https://scikit-learn.org/1.4/modules/generated/sklearn.ensemble.BaggingClassifier.html). The planner doesn't read either source or any measured failure; it sees signatures and passing baseline calls. Warnings-only comparison counts related old-version deprecation/removal warnings; it is not a full source review.

## Reproduce the shipped samples

CPython 3.12 on Linux. Install the hash-pinned environments using `uv`. In the repo root:

```sh
set -e
tmp="$(mktemp -d)"
for project in httpx sklearn; do
  for phase in old new; do
    uv venv --python 3.12 "$tmp/$project-$phase"
    uv pip sync --require-hashes --python "$tmp/$project-$phase/bin/python" "benchmark/$project/$phase.lock"
  done
done
bash benchmark/reproduce_observed_trials.sh "$tmp/run" \
  "$tmp/httpx-old/bin/python" "$tmp/httpx-new/bin/python" \
  "$tmp/sklearn-old/bin/python" "$tmp/sklearn-new/bin/python"
diff "$tmp/run/observed-data.mjs" demo-browser/observed-data.mjs
PYTHONDONTWRITEBYTECODE=1 python -m unittest discover -s benchmark -p test_observed_contracts.py
node --test test/observed-trial.test.mjs
```

## Try it on your own Python change

Copy a sample manifest. List up to eight directly defined Python callables as `"package.module:Class.method"` (or a module function), and up to sixteen smoke workflows. Expose a trusted local runner `run(flow_id)` that raises on failure or returns on success. Keep it isolated from work data and services. The output includes module/function names; review it before sharing.

```sh
old_env/bin/python tools/trace_python_contracts.py capture case-input.json --runner my_local_probes:run > old.json
new_env/bin/python tools/trace_python_contracts.py signatures case-input.json > new.json
python tools/trace_python_contracts.py case case-input.json --baseline old.json --target new.json > nexus-case.json
```

Open the offline lab, import `nexus-case.json` under **Bring your own change**, and export a blank checklist. Its fingerprint includes the compared signatures in addition to the captured graph. Use a separate target test run to score the result.

The tool imports and executes the trusted runner; it is not a sandbox. Capture tries to block DNS and socket connections and does not export values, paths or probe output. Audit hooks do not cover all forms of I/O or arbitrary native code. A failed or unobserved workflow stays unclassified; do not infer safety. This intentionally misses logic changes with unchanged signatures, paths not executed, non-instrumentable descriptors (e.g. C methods), omitted changes hidden behind `**kwargs`, and functions previously bound to aliases rather than called through the patched object. It covers a targeted compatibility review, not automatic full-project migration.
