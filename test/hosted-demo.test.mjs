import {test} from "node:test";
import assert from "node:assert/strict";
import route from "../api/demo-case.mjs";

test("hosted demo safely reads only the fixed public sample", async (t) => {
  const names=["NEXUS_SUPABASE_URL","NEXUS_SUPABASE_PUBLISHABLE_KEY"];
  const saved=names.map(name=>process.env[name]);
  t.after(()=>names.forEach((name,i)=>saved[i]===undefined ? delete process.env[name] : process.env[name]=saved[i]));
  const sample={format:"nexus-retest/v1",change:"Test deployment",target:"a",nodes:[{id:"a",title:"Fictional"}],edges:[]};
  process.env[names[0]]="https://testonly.supabase.co";
  process.env[names[1]]="sb_publishable_fixture_not_a_key";
  let calls=0;
  const stub=t.mock.method(globalThis,"fetch",async (url,opts)=>{
    calls++;
    assert.equal(url.origin,"https://testonly.supabase.co");
    assert.equal(url.pathname,"/rest/v1/nexus_demo_cases");
    assert.equal(url.searchParams.get("slug"),"eq.pilot-template-v1");
    assert.equal(url.searchParams.get("select"),"payload");
    assert.equal(opts.headers.apikey,"sb_publishable_fixture_not_a_key");
    assert.equal(opts.redirect,"error");
    return Response.json([{payload:sample}]);
  });
  const url="https://demo.invalid/api/demo-case?slug=untrusted";
  assert.equal((await route.fetch(new Request(url,{method:"POST"}))).status,405);
  assert.equal(calls,0);
  const success=await route.fetch(new Request(url));
  assert.equal(success.status,200);
  assert.deepEqual(await success.json(),sample);
  assert.equal(calls,1);
  stub.mock.mockImplementation(async()=>Response.json([{payload:{}}]));
  assert.equal((await route.fetch(new Request(url))).status,503);
  delete process.env[names[1]];
  assert.equal((await route.fetch(new Request(url))).status,503);
});
