// As-of inputs: use only versioned package metadata and the dated pre-release
// announcement. Do not add successor release notes to this module.
export const PUBLIC_CASE = Object.freeze({
  id: "numpy-2-rc1",
  title: "NumPy 2.0: the compatibility ripple",
  asOf: "2024-03-31",
  proposal: "2.0.0",
  upstream: {
    id: "numpy", name: "NumPy", published: "2024-03-30",
    title: "NumPy 2.0.0rc1 announcement",
    url: "https://mail.python.org/archives/list/scipy-dev%40python.org/thread/PDVP2BH77KHIBBW7UMJCNATXIDFRXBRQ/",
    excerpt: "The NumPy team announced the first release candidate and linked the migration guide and advice for downstream package authors."
  },
  packages: [
    { id: "scipy", name: "SciPy", version: "1.12.0" },
    { id: "pandas", name: "pandas", version: "2.2.1" },
    { id: "scikit-learn", name: "scikit-learn", version: "1.4.1.post1" },
    { id: "streamlit", name: "Streamlit", version: "1.32.2" },
  ],
  dependencies: [
    {
      from: "scipy", to: "numpy", upper: "1.29.0", published: "2024-01-20",
      title: "SciPy 1.12.0 package metadata", excerpt: "numpy>=1.22.4,<1.29.0",
      url: "https://github.com/scipy/scipy/blob/v1.12.0/pyproject.toml#L50-L60"
    },
    {
      from: "pandas", to: "numpy", upper: "2.0.0", published: "2024-02-22",
      title: "pandas 2.2.1 package metadata", excerpt: "The published runtime constraints cap NumPy below 2 across the declared Python versions.",
      url: "https://github.com/pandas-dev/pandas/blob/v2.2.1/pyproject.toml#L30-L38"
    },
    {
      from: "scikit-learn", to: "numpy", upper: "2.0.0", published: "2024-02-16",
      title: "scikit-learn 1.4.1.post1 install metadata", excerpt: "Overwrite the dependencies to not allow for NumPy >= 2.0",
      url: "https://github.com/scikit-learn/scikit-learn/blob/1.4.1.post1/setup.py#L615-L623"
    },
    {
      from: "scikit-learn", to: "scipy", upper: "", published: "2024-02-16",
      title: "scikit-learn 1.4.1.post1 dependency list", excerpt: "SciPy is a build and install dependency; the recorded minimum version is 1.6.0.",
      url: "https://github.com/scikit-learn/scikit-learn/blob/1.4.1.post1/sklearn/_min_dependencies.py#L5-L20"
    },
    {
      from: "streamlit", to: "numpy", upper: "2.0.0", published: "2024-03-14",
      title: "Streamlit 1.32.2 install metadata", excerpt: "numpy>=1.19.3, <2",
      url: "https://github.com/streamlit/streamlit/blob/1.32.2/lib/setup.py#L33-L39"
    },
    {
      from: "streamlit", to: "pandas", upper: "", published: "2024-03-14",
      title: "Streamlit 1.32.2 install metadata", excerpt: "pandas>=1.3.0, <3",
      url: "https://github.com/streamlit/streamlit/blob/1.32.2/lib/setup.py#L36-L42"
    }
  ]
});
