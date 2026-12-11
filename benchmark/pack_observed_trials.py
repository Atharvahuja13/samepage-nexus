"""Pack automatically collected evidence and separate measured outcomes for WASM."""
from pathlib import Path
import json
import sys


def load(path):
    return json.loads(path.read_text(encoding="utf-8"))


store = Path(sys.argv[1])
evidence, measured = {}, {}
for demo, package in (("httpx","httpx"),("sklearn","scikit-learn")):
    sources = load(store / f"{demo}-plan.json")
    manifests = load(Path("benchmark") / demo / "capture-manifest.json")
    old = load(store / f"{demo}-old-results.json")
    new = load(store / f"{demo}-new-results.json")
    assert old["versions"].keys() == new["versions"].keys()
    assert [name for name,val in old["versions"].items() if new["versions"][name]!=val] == [package]
    assert old["workflows"].keys() == new["workflows"].keys() == sources["observations"].keys()
    evidence[demo] = {**sources,"workflows":manifests["workflows"]}
    measured[demo] = {"old":old,"next":new,"changedPackage":package}
print("// Generated from old-version calls, signatures, and separately measured smoke runs.")
print("export const evidence = " + json.dumps(evidence,indent=2,sort_keys=True) + ";")
print("export const measured = " + json.dumps(measured,indent=2,sort_keys=True) + ";")
