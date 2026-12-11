#!/usr/bin/env bash
# From repository root: reproduce_observed_trials.sh OUT HTTPX_OLD HTTPX_NEW SKLEARN_OLD SKLEARN_NEW
set -euo pipefail
if [[ $# -ne 5 ]]; then echo "Expected OUT and four isolated Python interpreters" >&2; exit 2; fi
out="$1"; shift
interpreters=("$@")
mkdir -p "$out"
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
sha256sum -c benchmark/sklearn/frozen-plan.sha256
for sample in httpx sklearn; do
 old="$1"; new="$2"; shift 2
 dir="benchmark/$sample"
 runner=measure; [[ "$sample" != sklearn ]] || runner=probes
 PYTHONPATH="$dir" "$old" tools/trace_python_contracts.py capture "$dir/capture-manifest.json" --runner "$runner:probe" > "$out/$sample-old.json"
 "$new" tools/trace_python_contracts.py signatures "$dir/capture-manifest.json" > "$out/$sample-new.json"
 python3 tools/trace_python_contracts.py case "$dir/capture-manifest.json" --baseline "$out/$sample-old.json" --target "$out/$sample-new.json" --include-observations > "$out/$sample-plan.json"
done
# Restore standard runtime entry points. No instrumentation is loaded in these processes.
set -- "${interpreters[@]}"
for sample in httpx sklearn; do
 dir="benchmark/$sample"
 if [[ "$sample" = httpx ]]; then runner=measure; else runner=probes; fi
 old="$1"; new="$2"; shift 2
 "$old" "$dir/$runner.py" > "$out/$sample-old-results.json"
 "$new" "$dir/$runner.py" > "$out/$sample-new-results.json"
done
python3 benchmark/pack_observed_trials.py "$out" > "$out/observed-data.mjs"
