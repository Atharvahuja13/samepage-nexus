export default {
  "numpy": "1.26.4",
  "pandas": "2.2.1",
  "phases": [
    {
      "fromId": "bottleneck",
      "seenWhile": [
        "bottleneck",
        "pandas",
        "patsy",
        "seaborn",
        "statsmodels",
        "xarray"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "h5py",
      "seenWhile": [
        "h5py"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "matplotlib",
      "seenWhile": [
        "matplotlib",
        "seaborn"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "matplotlib",
      "seenWhile": [
        "matplotlib",
        "seaborn"
      ],
      "toId": "packaging"
    },
    {
      "fromId": "matplotlib",
      "seenWhile": [
        "seaborn"
      ],
      "toId": "python-dateutil"
    },
    {
      "fromId": "numexpr",
      "seenWhile": [
        "numexpr",
        "pandas",
        "patsy",
        "seaborn",
        "statsmodels",
        "xarray"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "numpy",
      "seenWhile": [
        "scikit-learn",
        "scipy",
        "seaborn",
        "statsmodels"
      ],
      "toId": "scipy"
    },
    {
      "fromId": "pandas",
      "seenWhile": [
        "pandas",
        "patsy",
        "seaborn",
        "statsmodels",
        "xarray"
      ],
      "toId": "numexpr"
    },
    {
      "fromId": "pandas",
      "seenWhile": [
        "pandas",
        "patsy",
        "seaborn",
        "statsmodels",
        "xarray"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "pandas",
      "seenWhile": [
        "pandas",
        "patsy",
        "seaborn",
        "statsmodels",
        "xarray"
      ],
      "toId": "pyarrow"
    },
    {
      "fromId": "patsy",
      "seenWhile": [
        "patsy",
        "seaborn",
        "statsmodels"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "patsy",
      "seenWhile": [
        "patsy",
        "seaborn",
        "statsmodels"
      ],
      "toId": "pandas"
    },
    {
      "fromId": "scikit-learn",
      "seenWhile": [
        "scikit-learn"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "scikit-learn",
      "seenWhile": [
        "scikit-learn"
      ],
      "toId": "scipy"
    },
    {
      "fromId": "scipy",
      "seenWhile": [
        "scikit-learn",
        "scipy",
        "seaborn",
        "statsmodels"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "scipy",
      "seenWhile": [
        "scikit-learn",
        "scipy",
        "seaborn",
        "statsmodels"
      ],
      "toId": "packaging"
    },
    {
      "fromId": "seaborn",
      "seenWhile": [
        "seaborn"
      ],
      "toId": "matplotlib"
    },
    {
      "fromId": "seaborn",
      "seenWhile": [
        "seaborn"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "seaborn",
      "seenWhile": [
        "seaborn"
      ],
      "toId": "pandas"
    },
    {
      "fromId": "seaborn",
      "seenWhile": [
        "seaborn"
      ],
      "toId": "scipy"
    },
    {
      "fromId": "seaborn",
      "seenWhile": [
        "seaborn"
      ],
      "toId": "statsmodels"
    },
    {
      "fromId": "statsmodels",
      "seenWhile": [
        "seaborn",
        "statsmodels"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "statsmodels",
      "seenWhile": [
        "seaborn",
        "statsmodels"
      ],
      "toId": "packaging"
    },
    {
      "fromId": "statsmodels",
      "seenWhile": [
        "seaborn",
        "statsmodels"
      ],
      "toId": "pandas"
    },
    {
      "fromId": "statsmodels",
      "seenWhile": [
        "seaborn",
        "statsmodels"
      ],
      "toId": "patsy"
    },
    {
      "fromId": "statsmodels",
      "seenWhile": [
        "seaborn",
        "statsmodels"
      ],
      "toId": "scipy"
    },
    {
      "fromId": "xarray",
      "seenWhile": [
        "xarray"
      ],
      "toId": "bottleneck"
    },
    {
      "fromId": "xarray",
      "seenWhile": [
        "xarray"
      ],
      "toId": "numpy"
    },
    {
      "fromId": "xarray",
      "seenWhile": [
        "xarray"
      ],
      "toId": "packaging"
    },
    {
      "fromId": "xarray",
      "seenWhile": [
        "xarray"
      ],
      "toId": "pandas"
    }
  ]
};
