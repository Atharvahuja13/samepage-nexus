# NumPy wheel import comparison

This is a controlled **import-only** retrospective. SamePage Nexus uses an actual Relate traversal to prioritize packages using direct version constraints, compiled-wheel metadata and transitive graph paths. It never receives the import results in the trace function. Nothing in this trial claims these packages used Nexus, that installs resolve, or that an import tests all runtime behavior.

The fixed cohort contains the four packages already demonstrated, six compiled candidates (including published dependencies), three pure Python consumers, and unconnected controls. It was chosen for this experiment, not randomly sampled. The metadata graph is limited to these nodes. Python Packaging's normal PEP 508 marker handling selects environment-specific requirements before Relate runs. A compiled wheel depending on NumPy is coarse evidence worth review; that fact alone does not prove it uses NumPy's C ABI. The archived environment includes only binary wheels released before April 1 UTC, 2024, which resolve against NumPy 1.26.4. The overlay is the later NumPy 2.0.0 wheel; other packages stay the same. This intentionally tests a changed runtime rather than a legal resolver upgrade. One import from each package runs in a fresh process. Linux x86-64, CPython 3.12, single-threaded numeric libraries, Agg matplotlib backend. Do not extrapolate to other platforms.

## Reproduce on Linux x86-64 with CPython 3.12 and uv

Commands run in a temporary directory; they install hash-pinned public binary wheels into test directories, not the system. Resolve and install once, then the capture commands require no downloads.

```sh
root="$PWD" # repository root
lab=$(mktemp -d)
cd "$lab"
python3.12 -m venv --without-pip venv
uv pip sync --python "$lab/venv/bin/python" --require-hashes --only-binary :all: "$root/benchmark/numpy/requirements-march31.lock"
uv pip install --python "$lab/venv/bin/python" --target "$lab/override" --no-deps --only-binary :all: --require-hashes -r "$root/benchmark/numpy/numpy2-linux-cp312.lock"
"$lab/venv/bin/python" "$root/benchmark/numpy/measure.py" inputs "$lab/metadata.json"
"$lab/venv/bin/python" "$root/benchmark/numpy/measure.py" probes "$lab/outcomes.json" "$lab/override"
cd "$root"
node --test test/runtime-benchmark.test.mjs
```

The lock was independently resolved with `uv pip compile --exclude-newer '2024-04-01T00:00:00Z' --only-binary :all: --generate-hashes`, using `inputs.in`. The normalized pre-outcome metadata is in `metadata.json`; separately executed probe outcomes are in `outcomes.json`. The browser sources mirror both records; the test checks those copies.

## Results recorded

| Priority rule | Failures caught | Failures missed | Flagged but imported | Imports passed without flag |
| --- | ---: | ---: | ---: | ---: |
| Direct declared caps | 6 | 6 | 1 | 3 |
| Relate with declared or compiled-wheel evidence | 11 | 1 | 1 | 3 |
| Every connected package | 12 | 0 | 1 | 3 |

The stricter rule lost to broad reachability in this cohort. Patsy had a dependency path but no specific evidence the stricter rule recognized. Use the trace to prioritize high-evidence work, and keep connected-but-unconfirmed packages on the review list. Streamlit passed the selected import even though its declared NumPy cap makes the version change invalid for a normal install. Neither of these cases is discarded.

## Follow-up: recover the optional edge and change one dependency

On the original NumPy 1.26.4 and pandas 2.2.1 environment, `measure_intervention.py trace` wrapped normal imports and recorded successful calls between the packages in the cohort. It does not use the NumPy 2 results. Patsy imports pandas in this workload despite not declaring it as a required dependency. Adding this measured edge yields the path Patsy → pandas → NumPy and detects 12 of 12 import failures, tying broad dependency tracing rather than beating it. Sources are still labelled separately, and an import can be optional or conditional.

Keep NumPy at 2.0.0 and overlay only the hash-pinned pandas 2.2.2 wheel. [The maintainer notes](https://pandas.pydata.org/pandas-docs/version/2.2/whatsnew/v2.2.2.html) document the compatibility change. Relate chooses a retest list from the first capture without the new outcomes. Three imports recovered: pandas, Patsy, xarray. Two linked packages still failed: seaborn and statsmodels. Streamlit had already imported and still had a declared cap. This is one controlled retrospective intervention, not proof of production compatibility or a claim that all downstream packages will recover.

After the first trial's setup commands, run:

```sh
uv pip install --python "$lab/venv/bin/python" --target "$lab/pandas2" --no-deps --only-binary :all: --require-hashes -r "$root/benchmark/numpy/pandas2-linux-cp312.lock"
"$lab/venv/bin/python" "$root/benchmark/numpy/measure_intervention.py" trace "$lab/import-trace.json"
"$lab/venv/bin/python" "$root/benchmark/numpy/measure_intervention.py" intervention "$lab/intervention.json" "$lab/override" "$lab/pandas2"
cd "$root"
node --test test/closure-intervention.test.mjs
```
