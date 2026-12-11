// Plan inputs are versioned separately from runtime observations. These are
// hand-mapped source facts, not inferred telemetry or future outcome labels.
const httpx = "https://github.com/encode/httpx/blob/0.28.0/CHANGELOG.md";
const st = "https://github.com/encode/starlette/blob/0.36.3/starlette/testclient.py";
const fa = "https://github.com/fastapi/fastapi/blob/0.110.0/fastapi/testclient.py";
const oa = "https://github.com/openai/openai-python/blob/v1.55.2/src/openai/_base_client.py";
const t = "https://github.com/encode/httpx/blob/0.27.2/docs/advanced/transports.md";

export default {
  change: {title:"HTTPX 0.27.2 → 0.28.0", target:"httpx", removed:["app","proxies"], source:httpx },
  // null means fixed transport or routing hops; an unverified entry point
  // stays unresolved even if reachability is known.
  nodes:[
    {id:"httpx",title:"HTTPX 0.28.0"},
    {id:"client-app",title:"HTTPX Client(app=…)",feature:"app"},
    {id:"client-proxies",title:"HTTPX Client(proxies=…)",feature:"proxies"},
    {id:"async-proxies",title:"HTTPX AsyncClient(proxies=…)",feature:"proxies"},
    {id:"client-transport",title:"HTTPX Client(transport=…)"},
    {id:"async-transport",title:"HTTPX AsyncClient(transport=…)"},
    {id:"starlette-wrapper",title:"Starlette TestClient 0.36.3"},
    {id:"fastapi-wrapper",title:"FastAPI TestClient re-export"},
    {id:"openai-sync-default",title:"OpenAI default sync wrapper"},
    {id:"openai-async-default",title:"OpenAI default async wrapper"},
    {id:"openai-sync-injected",title:"OpenAI supplied sync client"},
    {id:"openai-async-injected",title:"OpenAI supplied async client"}
  ],
  flows:[
    {id:"starlette-testclient", title:"Starlette · TestClient GET", uses:"starlette-wrapper"},
    {id:"fastapi-testclient", title:"FastAPI · TestClient GET", uses:"fastapi-wrapper"},
    {id:"fastapi-asgi", title:"FastAPI · in-process ASGI transport GET", uses:"async-transport"},
    {id:"sdk-sync-default", title:"OpenAI SDK · default sync client", uses:"openai-sync-default"},
    {id:"sdk-async-default", title:"OpenAI SDK · default async client", uses:"openai-async-default"},
    {id:"sdk-sync-injected", title:"OpenAI SDK · supplied sync transport", uses:"openai-sync-injected"},
    {id:"sdk-async-injected", title:"OpenAI SDK · supplied async transport", uses:"openai-async-injected"},
    {id:"httpx-mock", title:"HTTPX · in-process mock transport GET", uses:"client-transport"},
    {id:"httpx-proxies", title:"HTTPX · legacy proxy constructor", uses:"client-proxies"},
    {id:"httpx-wsgi-app", title:"HTTPX · legacy WSGI shortcut GET", uses:"client-app"}
  ],
  links:[
    ["client-app","httpx",httpx],["client-proxies","httpx",httpx],["async-proxies","httpx",httpx],
    ["client-transport","httpx",t],["async-transport","httpx",t],
    ["starlette-wrapper","client-app",st],["fastapi-wrapper","starlette-wrapper",fa],
    ["openai-sync-default","client-proxies",oa],["openai-async-default","async-proxies",oa],
    ["openai-sync-injected","client-transport",oa],["openai-async-injected","async-transport",oa]
  ],
  entrySources: {
    "starlette-testclient":st,"fastapi-testclient":fa,"fastapi-asgi":t,
    "sdk-sync-default":oa,"sdk-async-default":oa,"sdk-sync-injected":oa,"sdk-async-injected":oa,
    "httpx-mock":t,"httpx-proxies":httpx,"httpx-wsgi-app":httpx
  }
};
