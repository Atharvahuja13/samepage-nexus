"""Freeze metadata first; run isolated NumPy 1.26.4 vs 2.0.0 import probes afterward."""
from importlib import metadata
from pathlib import Path
import json, os, platform, subprocess, sys
from packaging.markers import default_environment
from packaging.requirements import Requirement
from packaging.utils import canonicalize_name

MODULES = {
    "scipy":"scipy.linalg", "pandas":"pandas", "scikit-learn":"sklearn",
    "streamlit":"streamlit", "h5py":"h5py", "bottleneck":"bottleneck",
    "statsmodels":"statsmodels.api", "numexpr":"numexpr", "xarray":"xarray",
    "seaborn":"seaborn", "networkx":"networkx", "packaging":"packaging",
    "python-dateutil":"dateutil", "patsy":"patsy", "matplotlib":"matplotlib", "pyarrow":"pyarrow",
}
PROBE = """
import importlib,json,sys
import numpy
assert numpy.__version__ == sys.argv[2], numpy.__version__
try:
    importlib.import_module(sys.argv[1])
    result = dict(passed=True, error=None)
except Exception as e:
    result = dict(passed=False, error=type(e).__name__ + ': ' + str(e).splitlines()[0][:250] if str(e) else type(e).__name__)
print(json.dumps(result))
"""

def collect_inputs():
    nodes = [dict(id="numpy", module="numpy", version=metadata.version("numpy"))]
    for name,mod in MODULES.items():
        dist=metadata.distribution(name)
        wheel=dist.read_text("WHEEL") or ""
        nodes.append(dict(id=name, module=mod, version=dist.version,
            compiledWheel="Root-Is-Purelib: false" in wheel))
    edges = []
    env = {**default_environment(), "extra":""}
    seen = set(n["id"] for n in nodes)
    for item in nodes[1:]:
        for raw in (metadata.requires(item["id"]) or ()):
            req = Requirement(raw)
            dep = canonicalize_name(req.name)
            if dep not in seen or not (req.marker is None or req.marker.evaluate(env)):
                continue
            edges.append(dict(fromId=item["id"], toId=dep, requirement=str(req),
                blocksTarget=dep=="numpy" and not req.specifier.contains("2.0.0"),
                url=f"https://pypi.org/project/{item['id']}/{item['version']}/"))
    return dict(asOf="2024-03-31", platform=platform.system()+" "+platform.machine(),
        python=platform.python_version(), target="2.0.0", nodes=nodes, edges=edges)

def probes(numpy_path):
    minimal_env = {k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","SYSTEMROOT") if k in os.environ}
    minimal_env.update(PYTHONNOUSERSITE="1", PYTHONDONTWRITEBYTECODE="1", OPENBLAS_NUM_THREADS="1",
        OMP_NUM_THREADS="1", MKL_NUM_THREADS="1", MPLBACKEND="Agg", MPLCONFIGDIR=str(Path.cwd()/".matplotlib-cache"))
    results=[]
    for tag,path in (("1.26.4",None),("2.0.0",numpy_path)):
        env={**minimal_env}
        if path:
            env["PYTHONPATH"]=str(Path(path).resolve())
        run={}
        for name,mod in MODULES.items():
            try:
                p = subprocess.run([sys.executable,"-c",PROBE,mod,tag],env=env,
                    stdout=subprocess.PIPE,stderr=subprocess.PIPE,encoding="utf-8",timeout=24)
                if p.returncode==0:
                    run[name]=json.loads(p.stdout.splitlines()[-1])
                else:
                    run[name]=dict(passed=None,error="Probe setup or subprocess exited: "+str(p.returncode))
            except (subprocess.TimeoutExpired,IndexError,ValueError) as exc:
                run[name]=dict(passed=None,error="No valid probe result: "+type(exc).__name__)
        results.append(dict(numpy=tag,imports=run))
    return results

if __name__ == "__main__":
    phase,out,*rest = sys.argv[1:]
    if phase=="inputs":
        data=collect_inputs()
    elif phase=="probes" and rest:
        data=probes(rest[0])
    else:
        raise SystemExit("measure.py inputs OUT.json | probes OUT.json NUMPY_2_WHEEL_DIRECTORY")
    Path(out).write_text(json.dumps(data,indent=2,sort_keys=True)+"\n")
