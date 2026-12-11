import { normalizeCapsule } from "../demo-browser/capsule.mjs";

export default {
  async fetch(request) {
    if (request.method !== "GET") {
      return new Response(null, {status: 405, headers: {Allow: "GET"}});
    }
    const base = process.env.NEXUS_SUPABASE_URL;
    const key = process.env.NEXUS_SUPABASE_PUBLISHABLE_KEY;
    const unavailable = () => Response.json({error:"Cloud sample unavailable. Try the built-in case."},
      {status:503,headers:{"Cache-Control":"no-store"}});
    if (!base || !key) return unavailable();
    try {
      const origin = new URL(base);
      if (origin.protocol !== "https:" || !/^[a-z0-9]+\.supabase\.co$/.test(origin.hostname)) return unavailable();
      const url = new URL("/rest/v1/nexus_demo_cases", origin);
      url.search = new URLSearchParams({select:"payload",slug:"eq.pilot-template-v1",limit:"1"});
      const upstream = await fetch(url, {headers:{apikey:key,Accept:"application/json"},
        signal:AbortSignal.timeout(3500),redirect:"error",cache:"no-store"});
      if (!upstream.ok) return unavailable();
      const rows = await upstream.json();
      if (!Array.isArray(rows) || rows.length !== 1) return unavailable();
      const sample = normalizeCapsule(rows[0].payload);
      return Response.json(sample, {headers:{"Cache-Control":"public, max-age=60, s-maxage=300"}});
    } catch {
      return unavailable();
    }
  }
};
