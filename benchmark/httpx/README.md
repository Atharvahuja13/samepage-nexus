# Pinpoint the broken workflow: HTTPX 0.28.0

A selected historical replay. It tests workflows that import and use real releases, not a synthetic reproduction of library internals. No API call, test server, proxy service, or account is needed. The OpenAI SDK's custom-client checks pass through its real request and response parsing code using an in-process HTTPX mock transport; the default-client checks only test initialization. FastAPI and Starlette are tested in process.

[HTTPX 0.28.0 removed the legacy `app` and `proxies` arguments](https://github.com/encode/httpx/releases/tag/0.28.0). We held 16 other installed versions constant (including FastAPI 0.110.0, Starlette 0.36.3 and OpenAI Python SDK 1.55.2). All ten checks passed in the old environment. The checks were chosen to include both documented breakages and control paths using the same dependency. FastAPI re-exports Starlette's test client; such paths are not independent failures.

| Method | Failed checks flagged | Failed checks missed | Passing checks flagged |
|---|---:|---:|---:|
| Feature-scoped Relate paths | 6 | 0 | 0 |
| Flag every connected workflow | 6 | 0 | 4 |
| Follow matching warnings observed before upgrading | 4 | 2 | 0 |

What the graph found: the [FastAPI test client re-exports Starlette's TestClient](https://github.com/fastapi/fastapi/blob/0.110.0/fastapi/testclient.py), whose [pinned implementation](https://github.com/encode/starlette/blob/0.36.3/starlette/testclient.py) passes the removed `app` argument. The explicit ASGI transport does not. The [pinned OpenAI SDK's default client paths](https://github.com/openai/openai-python/blob/v1.55.2/src/openai/_base_client.py) pass `proxies`, but its supplied-client paths do not. Neither default SDK path emitted the matching warning on the old version as run here.

## Reproduce

Linux, CPython 3.12. The locks include hashes; install them in throwaway environments, not into a working project. The first installation needs package downloads. Probes strip proxy and OpenAI environment settings and block socket connections and DNS. An initial diagnostic attempt inherited a host proxy; it is not part of the recorded comparison. The final clean pair was run twice with identical output.

From the repository root, with `uv` installed:

```sh
sha256sum -c benchmark/httpx/frozen-plan.sha256
tmp="$(mktemp -d)"
for phase in old new; do
  uv venv --python 3.12 "$tmp/$phase"
  uv pip sync --python "$tmp/$phase/bin/python" --require-hashes "benchmark/httpx/$phase.lock"
  "$tmp/$phase/bin/python" benchmark/httpx/measure.py > "$tmp/$phase.json"
done
python3 benchmark/httpx/pack.py "$tmp/old.json" "$tmp/new.json" | diff - demo-browser/workflow-outcomes.mjs
node --test test/workflow-trial.test.mjs
```

Source map and measurements are separate modules. Ranking uses only the source paths and the published change list; the outcomes are used to score it, not to build it. The prior-warnings comparison checks what warnings the old-version workflow emitted, not what a full code audit could have found. A source-aware code audit could reconstruct the same facts without a graph.

**Limits:** historical cases were selected after the migration was known. They are not a blind held-out sample, and the paths were hand-mapped. This establishes correctness on the stated inputs and tradeoffs between the stated methods. It establishes neither automated dependency extraction, real team time savings, general accuracy, nor a guarantee that lower-priority checks are safe to skip.
