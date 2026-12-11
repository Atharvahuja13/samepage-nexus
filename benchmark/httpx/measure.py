"""Run one code path per clean subprocess, without an account or network."""
import argparse
import asyncio
import importlib.metadata
import json
import os
import platform
import subprocess
import sys
import warnings


def no_network(event, _args):
    if event in {"socket.connect", "socket.getaddrinfo"}:
        raise RuntimeError("Network use is prohibited during a probe.")


def probe(name):
    sys.addaudithook(no_network)
    import httpx

    async def run_async(kind):
        if kind == "fastapi-asgi":
            from fastapi import FastAPI
            app = FastAPI()

            @app.get("/health")
            def read_health():
                return {"ok": True}

            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                assert (await client.get("/health")).json() == {"ok": True}
        elif kind == "sdk-async-default":
            from openai import AsyncOpenAI
            async with AsyncOpenAI(api_key="offline-test"):
                pass
        elif kind == "sdk-async-injected":
            from openai import AsyncOpenAI
            async with httpx.AsyncClient(transport=httpx.MockTransport(models)) as client:
                async with AsyncOpenAI(api_key="offline-test", http_client=client) as sdk:
                    assert (await sdk.models.list()).data[0].id == "offline-model"

    def models(request):
        assert request.url.path == "/v1/models"
        return httpx.Response(200, json={"object": "list", "data": [
            {"id": "offline-model", "object": "model", "created": 0, "owned_by": "sandbox"}
        ]})

    if name == "starlette-testclient":
        from starlette.applications import Starlette
        from starlette.responses import JSONResponse
        from starlette.routing import Route
        from starlette.testclient import TestClient

        async def health(_request):
            return JSONResponse({"ok": True})

        with TestClient(Starlette(routes=[Route("/health", health)])) as client:
            assert client.get("/health").json() == {"ok": True}
    elif name == "fastapi-testclient":
        from fastapi import FastAPI
        from fastapi.testclient import TestClient
        app = FastAPI()

        @app.get("/health")
        def read_health():
            return {"ok": True}

        with TestClient(app) as client:
            assert client.get("/health").json() == {"ok": True}
    elif name in {"fastapi-asgi", "sdk-async-default", "sdk-async-injected"}:
        asyncio.run(run_async(name))
    elif name == "sdk-sync-default":
        from openai import OpenAI
        with OpenAI(api_key="offline-test"):
            pass
    elif name == "sdk-sync-injected":
        from openai import OpenAI
        with httpx.Client(transport=httpx.MockTransport(models)) as client:
            with OpenAI(api_key="offline-test", http_client=client) as sdk:
                assert sdk.models.list().data[0].id == "offline-model"
    elif name == "httpx-mock":
        with httpx.Client(transport=httpx.MockTransport(
            lambda _r: httpx.Response(200, json={"ok": True})
        )) as client:
            assert client.get("http://test/health").json() == {"ok": True}
    elif name == "httpx-proxies":
        with httpx.Client(proxies={"all://": "http://test:8080"}):
            pass
    elif name == "httpx-wsgi-app":
        def wsgi(_env, start):
            start("200 OK", [("Content-Type", "text/plain")])
            return [b"ok"]
        with httpx.Client(app=wsgi, base_url="http://test") as client:
            assert client.get("/health").text == "ok"
    else:
        raise ValueError("Unknown probe")


IDS = ("starlette-testclient", "fastapi-testclient", "fastapi-asgi", "sdk-sync-default",
       "sdk-async-default", "sdk-sync-injected", "sdk-async-injected", "httpx-mock",
       "httpx-proxies", "httpx-wsgi-app")
VERSIONS = ("httpx", "starlette", "fastapi", "openai", "anyio", "pydantic", "httpcore",
            "h11", "idna", "certifi", "sniffio", "typing-extensions", "annotated-types",
            "pydantic-core", "jiter", "distro", "tqdm")
if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--probe", choices=IDS)
    args = parser.parse_args()
    if args.probe:
        with warnings.catch_warnings(record=True) as found:
            warnings.simplefilter("always", DeprecationWarning)
            try:
                probe(args.probe)
            except Exception as exc:
                result = {"passed": False, "error": f"{type(exc).__name__}: {exc}"}
            else:
                result = {"passed": True, "error": None}
            result["warnings"] = list(dict.fromkeys(str(w.message) for w in found
                                        if "deprecated" in str(w.message).lower()))
        print(json.dumps(result))
    else:
        report = {"python": f"{sys.version_info.major}.{sys.version_info.minor}",
                  "platform": platform.system(),
                  "versions": {pkg: importlib.metadata.version(pkg) for pkg in VERSIONS},
                  "workflows": {}}
        clean = {k: v for k, v in os.environ.items() if not (k.upper().endswith("_PROXY") or k.upper().startswith("OPENAI_"))}
        for case in IDS:
            run = subprocess.run([sys.executable, __file__, "--probe", case], check=True,
                                 text=True, capture_output=True, timeout=15,
                                 env={**clean,"PYTHONHASHSEED":"0"})
            report["workflows"][case] = json.loads(run.stdout)
        print(json.dumps(report, indent=2, sort_keys=True))
