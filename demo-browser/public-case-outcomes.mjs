// Post-cutoff primary-source labels. These describe observable releases, not
// causation, deadline predictions, identification of every affected package,
// or a controlled benchmark. public-case.mjs does not import this module.
export const RELEASE_OUTCOMES = Object.freeze([
  {
    id: "scipy", version: "1.13.0", published: "2024-04-02",
    description: "SciPy says this was its first stable release to support NumPy 2.x.",
    url: "https://scipy.org/news/#2024"
  },
  {
    id: "scikit-learn", version: "1.4.2", published: "2024-04-09",
    description: "The scikit-learn changelog says this release added NumPy 2 support.",
    url: "https://scikit-learn.org/1.4/whats_new/v1.4.html#version-1-4-2",
    dateUrl: "https://pypi.org/project/scikit-learn/1.4.2/"
  },
  {
    id: "pandas", version: "2.2.2", published: "2024-04-10",
    description: "pandas identifies this as its first release generally compatible with NumPy 2.0; some dtype limitations remained.",
    url: "https://pandas.pydata.org/pandas-docs/version/2.2/whatsnew/v2.2.2.html#pandas-2-2-2-is-now-compatible-with-numpy-2-0"
  },
  {
    id: "streamlit", version: "1.37.0", published: "2024-07-25",
    description: "The Streamlit changelog records NumPy 2.0 support in this release.",
    url: "https://docs.streamlit.io/develop/quick-reference/release-notes/2024#version-1370"
  }
]);
