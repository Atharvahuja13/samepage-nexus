"""Selected offline estimator paths, with no package versions encoded here."""
import argparse
from importlib.metadata import version
import json
import os
import subprocess
import sys
import warnings

CASES = {
    "encoder-legacy": "Categorical encoding via sparse=",
    "encoder-wrapper": "Pipeline calls an older encoder wrapper",
    "encoder-current": "Categorical encoding via sparse_output=",
    "encoder-default": "Categorical encoding via supported defaults",
    "bagging-legacy": "Bagging uses base_estimator=",
    "bagging-current": "Bagging uses estimator=",
    "scaler": "Numeric scaling outside watched entry points",
}


def old_factory():
    from sklearn.preprocessing import OneHotEncoder
    return OneHotEncoder(sparse=False)


def probe(name):
    import numpy as np
    from sklearn.ensemble import BaggingClassifier
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder, StandardScaler
    from sklearn.tree import DecisionTreeClassifier

    data = [["A"], ["B"], ["A"], ["B"]]
    if name == "encoder-legacy":
        value = OneHotEncoder(sparse=False).fit_transform(data)
        assert np.array_equal(value, [[1,0],[0,1],[1,0],[0,1]])
    elif name == "encoder-wrapper":
        value = Pipeline([("category",old_factory())]).fit_transform(data)
        assert value.shape == (4,2)
    elif name == "encoder-current":
        value = OneHotEncoder(sparse_output=False).fit_transform(data)
        assert isinstance(value,np.ndarray) and value.shape == (4,2)
    elif name == "encoder-default":
        value = OneHotEncoder().fit_transform(data)
        assert value.toarray().shape == (4,2)
    elif name in {"bagging-current","bagging-legacy"}:
        key = "base_estimator" if name=="bagging-legacy" else "estimator"
        x, y = [[0],[1],[2],[3],[4],[5],[6],[7]], [0,0,0,0,1,1,1,1]
        estimator = BaggingClassifier(n_estimators=3, random_state=42, **{key:DecisionTreeClassifier()})
        value = estimator.fit(x,y).predict(x)
        assert value.shape == (8,) and set(value) <= {0,1}
    elif name == "scaler":
        assert np.isclose(StandardScaler().fit_transform([[1.0],[3.0]]).sum(),0)
    else:
        raise ValueError("Unknown probe")


def run_one(flow):
    with warnings.catch_warnings(record=True) as captured:
        warnings.simplefilter("always")
        try:
            probe(flow)
            result = {"passed":True, "error":None}
        except Exception as exc:
            result = {"passed":False, "error":f"{type(exc).__name__}: {exc}"}
    result["warnings"] = [str(w.message) for w in captured if "deprecated" in str(w.message).lower() or "will be removed" in str(w.message).lower()]
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe",choices=CASES)
    args = parser.parse_args()
    if args.probe:
        print(json.dumps(run_one(args.probe)))
    else:
        env = {**os.environ, "PYTHONHASHSEED":"0", "OPENBLAS_NUM_THREADS":"1", "OMP_NUM_THREADS":"1"}
        runs = {}
        for flow in CASES:
            process = subprocess.run([sys.executable,__file__,"--probe",flow],env=env,check=True,
                                     text=True,capture_output=True,timeout=25)
            runs[flow] = json.loads(process.stdout)
        print(json.dumps({"versions":{x:version(x) for x in
                          ("scikit-learn","numpy","scipy","joblib","threadpoolctl")},
                          "workflows":runs},sort_keys=True,indent=2))
