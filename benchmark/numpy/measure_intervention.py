"""Record imports with the original environment; measure a single-wheel change separately."""
from importlib import metadata
from pathlib import Path
import json, os, subprocess, sys
from measure import MODULES

TRACE = '''
import builtins, importlib, json, sys
assert __import__("numpy").__version__ == "1.26.4"
names=json.loads(sys.argv[2])
found=set()
native_import=builtins.__import__
def traced(name, globals=None, locals=None, fromlist=(), level=0):
    result=native_import(name,globals,locals,fromlist,level)
    if level==0 and globals:
        owner=names.get(globals.get("__name__","").split(".")[0])
        requested=names.get(name.split(".")[0])
        if owner and requested and owner!=requested:
            found.add((owner,requested))
    return result
builtins.__import__=traced
try:
    importlib.import_module(sys.argv[1])
finally:
    builtins.__import__=native_import
print(json.dumps(sorted(found)))
'''
PROBE = '''
import importlib, json, sys
from importlib import metadata
assert metadata.version("numpy") == "2.0.0"
assert metadata.version("pandas") == "2.2.2"
try:
    importlib.import_module(sys.argv[1])
    result = dict(passed=True,error=None)
except Exception as exc:
    result=dict(passed=False,error=type(exc).__name__+": "+str(exc).splitlines()[0][:240] if str(exc) else type(exc).__name__)
print(json.dumps(result))
'''

def run(code,args,overlay=None):
    env={k:os.environ[k] for k in ("PATH","HOME","LANG","LC_ALL","SYSTEMROOT") if k in os.environ}
    env.update(PYTHONNOUSERSITE="1",PYTHONDONTWRITEBYTECODE="1",OPENBLAS_NUM_THREADS="1",
        OMP_NUM_THREADS="1",MKL_NUM_THREADS="1",MPLBACKEND="Agg",MPLCONFIGDIR=str(Path.cwd()/".matplotlib-cache"))
    if overlay:
        env["PYTHONPATH"]=os.pathsep.join(str(Path(p).resolve()) for p in overlay)
    p=subprocess.run([sys.executable,"-c",code,*args],stdout=subprocess.PIPE,stderr=subprocess.PIPE,
        env=env,timeout=25,text=True)
    if p.returncode!=0:
        raise RuntimeError("Isolated capture failed for "+args[0]+" (exit "+str(p.returncode)+")")
    return json.loads(p.stdout.splitlines()[-1])

if __name__=="__main__":
    mode,out,*overlays=sys.argv[1:]
    if mode=="trace" and not overlays:
        assert metadata.version("numpy")=="1.26.4" and metadata.version("pandas")=="2.2.1"
        names={mod.split(".")[0]:dist for dist,mod in {**MODULES,"numpy":"numpy"}.items()}
        edges={}
        for trigger,mod in MODULES.items():
            for a,b in run(TRACE,[mod,json.dumps(names)]):
                edges.setdefault((a,b),[]).append(trigger)
        data=dict(numpy="1.26.4",pandas="2.2.1",phases=[
            dict(fromId=a,toId=b,seenWhile=sorted(set(triggers))) for (a,b),triggers in sorted(edges.items())])
    elif mode=="intervention" and len(overlays)==2:
        data=dict(numpy="2.0.0",pandas="2.2.2",
            imports={k:run(PROBE,[m],overlays) for k,m in MODULES.items()})
    else:
        raise SystemExit("measure_intervention.py trace OUT | intervention OUT NUMPY_WHEEL_DIR PANDAS_WHEEL_DIR")
    Path(out).write_text(json.dumps(data,indent=2,sort_keys=True)+"\n")
