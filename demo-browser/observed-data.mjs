// Generated from old-version calls, signatures, and separately measured smoke runs.
export const evidence = {
  "httpx": {
    "case": {
      "change": "HTTPX 0.27.2 \u2192 0.28.0 from observed constructor calls \u00b7 signatures 1d9b957dedf1",
      "changedFeatures": [
        "AsyncClient.__init__.app",
        "AsyncClient.__init__.proxies",
        "Client.__init__.app",
        "Client.__init__.proxies"
      ],
      "edges": [
        {
          "feature": "Client.__init__.app",
          "from": "trace-Client.__init__.app",
          "source": "Old signature accepted app; target signature does not and has no **kwargs.",
          "to": "trace-target"
        },
        {
          "from": "starlette-testclient",
          "source": "Observed keyword name at old-version call from starlette.testclient.__init__:429.",
          "to": "trace-Client.__init__.app"
        },
        {
          "from": "fastapi-testclient",
          "source": "Observed keyword name at old-version call from starlette.testclient.__init__:429.",
          "to": "trace-Client.__init__.app"
        },
        {
          "from": "trace-observed-other",
          "source": "Captured calls used no removed name in the monitored signatures.",
          "to": "trace-target"
        },
        {
          "from": "fastapi-asgi",
          "source": "Old-version call observed from measure.run_async:31.",
          "to": "trace-observed-other"
        },
        {
          "feature": "Client.__init__.proxies",
          "from": "trace-Client.__init__.proxies",
          "source": "Old signature accepted proxies; target signature does not and has no **kwargs.",
          "to": "trace-target"
        },
        {
          "from": "sdk-sync-default",
          "source": "Observed keyword name at old-version call from openai._base_client.__init__:755.",
          "to": "trace-Client.__init__.proxies"
        },
        {
          "feature": "AsyncClient.__init__.proxies",
          "from": "trace-AsyncClient.__init__.proxies",
          "source": "Old signature accepted proxies; target signature does not and has no **kwargs.",
          "to": "trace-target"
        },
        {
          "from": "sdk-async-default",
          "source": "Observed keyword name at old-version call from openai._base_client.__init__:1335.",
          "to": "trace-AsyncClient.__init__.proxies"
        },
        {
          "from": "sdk-sync-injected",
          "source": "Old-version call observed from measure.probe:81.",
          "to": "trace-observed-other"
        },
        {
          "from": "sdk-async-injected",
          "source": "Old-version call observed from measure.run_async:41.",
          "to": "trace-observed-other"
        },
        {
          "from": "httpx-mock",
          "source": "Old-version call observed from measure.probe:85.",
          "to": "trace-observed-other"
        },
        {
          "from": "httpx-proxies",
          "source": "Observed keyword name at old-version call from measure.probe:90.",
          "to": "trace-Client.__init__.proxies"
        },
        {
          "from": "httpx-wsgi-app",
          "source": "Observed keyword name at old-version call from measure.probe:96.",
          "to": "trace-Client.__init__.app"
        }
      ],
      "format": "nexus-retest/v2",
      "nodes": [
        {
          "id": "trace-target",
          "title": "Proposed API signature change"
        },
        {
          "id": "starlette-testclient",
          "title": "Starlette \u00b7 TestClient GET"
        },
        {
          "id": "fastapi-testclient",
          "title": "FastAPI \u00b7 TestClient GET"
        },
        {
          "id": "fastapi-asgi",
          "title": "FastAPI \u00b7 in-process ASGI transport GET"
        },
        {
          "id": "sdk-sync-default",
          "title": "OpenAI SDK \u00b7 default sync client"
        },
        {
          "id": "sdk-async-default",
          "title": "OpenAI SDK \u00b7 default async client"
        },
        {
          "id": "sdk-sync-injected",
          "title": "OpenAI SDK \u00b7 supplied sync transport"
        },
        {
          "id": "sdk-async-injected",
          "title": "OpenAI SDK \u00b7 supplied async transport"
        },
        {
          "id": "httpx-mock",
          "title": "HTTPX \u00b7 in-process mock transport GET"
        },
        {
          "id": "httpx-proxies",
          "title": "HTTPX \u00b7 legacy proxy constructor"
        },
        {
          "id": "httpx-wsgi-app",
          "title": "HTTPX \u00b7 legacy WSGI shortcut GET"
        },
        {
          "id": "trace-Client.__init__.app",
          "title": "httpx:Client.__init__(app=\u2026)"
        },
        {
          "id": "trace-observed-other",
          "title": "Other observed calls; no removed keyword observed"
        },
        {
          "id": "trace-Client.__init__.proxies",
          "title": "httpx:Client.__init__(proxies=\u2026)"
        },
        {
          "id": "trace-AsyncClient.__init__.proxies",
          "title": "httpx:AsyncClient.__init__(proxies=\u2026)"
        }
      ],
      "target": "trace-target"
    },
    "observations": {
      "fastapi-asgi": {
        "matched": [],
        "status": "observed"
      },
      "fastapi-testclient": {
        "matched": [
          "httpx:Client.__init__:app"
        ],
        "status": "observed"
      },
      "httpx-mock": {
        "matched": [],
        "status": "observed"
      },
      "httpx-proxies": {
        "matched": [
          "httpx:Client.__init__:proxies"
        ],
        "status": "observed"
      },
      "httpx-wsgi-app": {
        "matched": [
          "httpx:Client.__init__:app"
        ],
        "status": "observed"
      },
      "sdk-async-default": {
        "matched": [
          "httpx:AsyncClient.__init__:proxies"
        ],
        "status": "observed"
      },
      "sdk-async-injected": {
        "matched": [],
        "status": "observed"
      },
      "sdk-sync-default": {
        "matched": [
          "httpx:Client.__init__:proxies"
        ],
        "status": "observed"
      },
      "sdk-sync-injected": {
        "matched": [],
        "status": "observed"
      },
      "starlette-testclient": {
        "matched": [
          "httpx:Client.__init__:app"
        ],
        "status": "observed"
      }
    },
    "removed": [
      [
        "httpx:Client.__init__",
        "app"
      ],
      [
        "httpx:Client.__init__",
        "proxies"
      ],
      [
        "httpx:AsyncClient.__init__",
        "app"
      ],
      [
        "httpx:AsyncClient.__init__",
        "proxies"
      ]
    ],
    "workflows": [
      {
        "id": "starlette-testclient",
        "title": "Starlette \u00b7 TestClient GET"
      },
      {
        "id": "fastapi-testclient",
        "title": "FastAPI \u00b7 TestClient GET"
      },
      {
        "id": "fastapi-asgi",
        "title": "FastAPI \u00b7 in-process ASGI transport GET"
      },
      {
        "id": "sdk-sync-default",
        "title": "OpenAI SDK \u00b7 default sync client"
      },
      {
        "id": "sdk-async-default",
        "title": "OpenAI SDK \u00b7 default async client"
      },
      {
        "id": "sdk-sync-injected",
        "title": "OpenAI SDK \u00b7 supplied sync transport"
      },
      {
        "id": "sdk-async-injected",
        "title": "OpenAI SDK \u00b7 supplied async transport"
      },
      {
        "id": "httpx-mock",
        "title": "HTTPX \u00b7 in-process mock transport GET"
      },
      {
        "id": "httpx-proxies",
        "title": "HTTPX \u00b7 legacy proxy constructor"
      },
      {
        "id": "httpx-wsgi-app",
        "title": "HTTPX \u00b7 legacy WSGI shortcut GET"
      }
    ]
  },
  "sklearn": {
    "case": {
      "change": "scikit-learn 1.3.2 \u2192 1.4.2 from observed estimator calls \u00b7 signatures 031fa9b54c60",
      "changedFeatures": [
        "OneHotEncoder.__init__.sparse",
        "feature-af6030914e55f562"
      ],
      "edges": [
        {
          "feature": "OneHotEncoder.__init__.sparse",
          "from": "trace-OneHotEncoder.__init__.sparse",
          "source": "Old signature accepted sparse; target signature does not and has no **kwargs.",
          "to": "trace-target"
        },
        {
          "from": "encoder-legacy",
          "source": "Observed keyword name at old-version call from probes.probe:35.",
          "to": "trace-OneHotEncoder.__init__.sparse"
        },
        {
          "from": "encoder-wrapper",
          "source": "Observed keyword name at old-version call from probes.old_factory:23.",
          "to": "trace-OneHotEncoder.__init__.sparse"
        },
        {
          "from": "trace-observed-other",
          "source": "Captured calls used no removed name in the monitored signatures.",
          "to": "trace-target"
        },
        {
          "from": "encoder-current",
          "source": "Old-version call observed from probes.probe:41.",
          "to": "trace-observed-other"
        },
        {
          "from": "encoder-default",
          "source": "Old-version call observed from probes.probe:44.",
          "to": "trace-observed-other"
        },
        {
          "feature": "feature-af6030914e55f562",
          "from": "trace-feature-af6030914e55f562",
          "source": "Old signature accepted base_estimator; target signature does not and has no **kwargs.",
          "to": "trace-target"
        },
        {
          "from": "bagging-legacy",
          "source": "Observed keyword name at old-version call from probes.probe:49.",
          "to": "trace-feature-af6030914e55f562"
        },
        {
          "from": "bagging-current",
          "source": "Old-version call observed from probes.probe:49.",
          "to": "trace-observed-other"
        }
      ],
      "format": "nexus-retest/v2",
      "nodes": [
        {
          "id": "trace-target",
          "title": "Proposed API signature change"
        },
        {
          "id": "encoder-legacy",
          "title": "Categorical encoding via sparse="
        },
        {
          "id": "encoder-wrapper",
          "title": "Pipeline calls an older encoder wrapper"
        },
        {
          "id": "encoder-current",
          "title": "Categorical encoding via sparse_output="
        },
        {
          "id": "encoder-default",
          "title": "Categorical encoding via supported defaults"
        },
        {
          "id": "bagging-legacy",
          "title": "Bagging uses base_estimator="
        },
        {
          "id": "bagging-current",
          "title": "Bagging uses estimator="
        },
        {
          "id": "scaler",
          "title": "Numeric scaling outside watched entry points"
        },
        {
          "id": "trace-OneHotEncoder.__init__.sparse",
          "title": "sklearn.preprocessing:OneHotEncoder.__init__(sparse=\u2026)"
        },
        {
          "id": "trace-observed-other",
          "title": "Other observed calls; no removed keyword observed"
        },
        {
          "id": "trace-feature-af6030914e55f562",
          "title": "sklearn.ensemble:BaggingClassifier.__init__(base_estimator=\u2026)"
        }
      ],
      "target": "trace-target"
    },
    "observations": {
      "bagging-current": {
        "matched": [],
        "status": "observed"
      },
      "bagging-legacy": {
        "matched": [
          "sklearn.ensemble:BaggingClassifier.__init__:base_estimator"
        ],
        "status": "observed"
      },
      "encoder-current": {
        "matched": [],
        "status": "observed"
      },
      "encoder-default": {
        "matched": [],
        "status": "observed"
      },
      "encoder-legacy": {
        "matched": [
          "sklearn.preprocessing:OneHotEncoder.__init__:sparse"
        ],
        "status": "observed"
      },
      "encoder-wrapper": {
        "matched": [
          "sklearn.preprocessing:OneHotEncoder.__init__:sparse"
        ],
        "status": "observed"
      },
      "scaler": {
        "matched": [],
        "status": "no-monitored-call"
      }
    },
    "removed": [
      [
        "sklearn.preprocessing:OneHotEncoder.__init__",
        "sparse"
      ],
      [
        "sklearn.ensemble:BaggingClassifier.__init__",
        "base_estimator"
      ]
    ],
    "workflows": [
      {
        "id": "encoder-legacy",
        "title": "Categorical encoding via sparse="
      },
      {
        "id": "encoder-wrapper",
        "title": "Pipeline calls an older encoder wrapper"
      },
      {
        "id": "encoder-current",
        "title": "Categorical encoding via sparse_output="
      },
      {
        "id": "encoder-default",
        "title": "Categorical encoding via supported defaults"
      },
      {
        "id": "bagging-legacy",
        "title": "Bagging uses base_estimator="
      },
      {
        "id": "bagging-current",
        "title": "Bagging uses estimator="
      },
      {
        "id": "scaler",
        "title": "Numeric scaling outside watched entry points"
      }
    ]
  }
};
export const measured = {
  "httpx": {
    "changedPackage": "httpx",
    "next": {
      "platform": "Linux",
      "python": "3.12",
      "versions": {
        "annotated-types": "0.7.0",
        "anyio": "4.6.2.post1",
        "certifi": "2024.8.30",
        "distro": "1.9.0",
        "fastapi": "0.110.0",
        "h11": "0.14.0",
        "httpcore": "1.0.7",
        "httpx": "0.28.0",
        "idna": "3.10",
        "jiter": "0.7.1",
        "openai": "1.55.2",
        "pydantic": "2.9.2",
        "pydantic-core": "2.23.4",
        "sniffio": "1.3.1",
        "starlette": "0.36.3",
        "tqdm": "4.67.1",
        "typing-extensions": "4.12.2"
      },
      "workflows": {
        "fastapi-asgi": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "fastapi-testclient": {
          "error": "TypeError: Client.__init__() got an unexpected keyword argument 'app'",
          "passed": false,
          "warnings": []
        },
        "httpx-mock": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "httpx-proxies": {
          "error": "TypeError: Client.__init__() got an unexpected keyword argument 'proxies'",
          "passed": false,
          "warnings": []
        },
        "httpx-wsgi-app": {
          "error": "TypeError: Client.__init__() got an unexpected keyword argument 'app'",
          "passed": false,
          "warnings": []
        },
        "sdk-async-default": {
          "error": "TypeError: AsyncClient.__init__() got an unexpected keyword argument 'proxies'",
          "passed": false,
          "warnings": []
        },
        "sdk-async-injected": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "sdk-sync-default": {
          "error": "TypeError: Client.__init__() got an unexpected keyword argument 'proxies'",
          "passed": false,
          "warnings": []
        },
        "sdk-sync-injected": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "starlette-testclient": {
          "error": "TypeError: Client.__init__() got an unexpected keyword argument 'app'",
          "passed": false,
          "warnings": []
        }
      }
    },
    "old": {
      "platform": "Linux",
      "python": "3.12",
      "versions": {
        "annotated-types": "0.7.0",
        "anyio": "4.6.2.post1",
        "certifi": "2024.8.30",
        "distro": "1.9.0",
        "fastapi": "0.110.0",
        "h11": "0.14.0",
        "httpcore": "1.0.7",
        "httpx": "0.27.2",
        "idna": "3.10",
        "jiter": "0.7.1",
        "openai": "1.55.2",
        "pydantic": "2.9.2",
        "pydantic-core": "2.23.4",
        "sniffio": "1.3.1",
        "starlette": "0.36.3",
        "tqdm": "4.67.1",
        "typing-extensions": "4.12.2"
      },
      "workflows": {
        "fastapi-asgi": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "fastapi-testclient": {
          "error": null,
          "passed": true,
          "warnings": [
            "The 'app' shortcut is now deprecated. Use the explicit style 'transport=WSGITransport(app=...)' instead."
          ]
        },
        "httpx-mock": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "httpx-proxies": {
          "error": null,
          "passed": true,
          "warnings": [
            "The 'proxies' argument is now deprecated. Use 'proxy' or 'mounts' instead."
          ]
        },
        "httpx-wsgi-app": {
          "error": null,
          "passed": true,
          "warnings": [
            "The 'app' shortcut is now deprecated. Use the explicit style 'transport=WSGITransport(app=...)' instead."
          ]
        },
        "sdk-async-default": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "sdk-async-injected": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "sdk-sync-default": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "sdk-sync-injected": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "starlette-testclient": {
          "error": null,
          "passed": true,
          "warnings": [
            "The 'app' shortcut is now deprecated. Use the explicit style 'transport=WSGITransport(app=...)' instead."
          ]
        }
      }
    }
  },
  "sklearn": {
    "changedPackage": "scikit-learn",
    "next": {
      "versions": {
        "joblib": "1.3.2",
        "numpy": "1.26.4",
        "scikit-learn": "1.4.2",
        "scipy": "1.12.0",
        "threadpoolctl": "3.3.0"
      },
      "workflows": {
        "bagging-current": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "bagging-legacy": {
          "error": "TypeError: BaggingClassifier.__init__() got an unexpected keyword argument 'base_estimator'",
          "passed": false,
          "warnings": []
        },
        "encoder-current": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "encoder-default": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "encoder-legacy": {
          "error": "TypeError: OneHotEncoder.__init__() got an unexpected keyword argument 'sparse'",
          "passed": false,
          "warnings": []
        },
        "encoder-wrapper": {
          "error": "TypeError: OneHotEncoder.__init__() got an unexpected keyword argument 'sparse'",
          "passed": false,
          "warnings": []
        },
        "scaler": {
          "error": null,
          "passed": true,
          "warnings": []
        }
      }
    },
    "old": {
      "versions": {
        "joblib": "1.3.2",
        "numpy": "1.26.4",
        "scikit-learn": "1.3.2",
        "scipy": "1.12.0",
        "threadpoolctl": "3.3.0"
      },
      "workflows": {
        "bagging-current": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "bagging-legacy": {
          "error": null,
          "passed": true,
          "warnings": [
            "`base_estimator` was renamed to `estimator` in version 1.2 and will be removed in 1.4."
          ]
        },
        "encoder-current": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "encoder-default": {
          "error": null,
          "passed": true,
          "warnings": []
        },
        "encoder-legacy": {
          "error": null,
          "passed": true,
          "warnings": [
            "`sparse` was renamed to `sparse_output` in version 1.2 and will be removed in 1.4. `sparse_output` is ignored unless you leave `sparse` to its default value."
          ]
        },
        "encoder-wrapper": {
          "error": null,
          "passed": true,
          "warnings": [
            "`sparse` was renamed to `sparse_output` in version 1.2 and will be removed in 1.4. `sparse_output` is ignored unless you leave `sparse` to its default value."
          ]
        },
        "scaler": {
          "error": null,
          "passed": true,
          "warnings": []
        }
      }
    }
  }
};
