import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import specimen from "../demo-browser/workflow-inputs.mjs";
import outcomes from "../demo-browser/workflow-outcomes.mjs";
import { workflowPlan, workflowResults } from "../demo-browser/workflow-trial.mjs";

initSync({module:readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm",import.meta.url))});
async function trace(input) {
  const db=new RelateDb();
  try { return await workflowPlan(db,input); } finally { db.free(); }
}

test("real shared graph prioritizes routes to removed HTTPX features",async()=>{
  const plan=await trace(specimen);
  const find=(id)=>plan.find(x=>x.id===id);
  assert.equal(find("fastapi-testclient").match,"app");
  assert.ok(find("fastapi-testclient").path.names.includes("Starlette TestClient 0.36.3"));
  assert.equal(find("fastapi-asgi").state,"low");
  assert.equal(find("sdk-sync-default").match,"proxies");
  assert.equal(find("sdk-sync-injected").state,"low");
  assert.ok(plan.every(r=>r.path.sources.every(p=>p.startsWith("https://github.com/"))));
  const modified={...specimen,links:specimen.links.filter(([from])=>from!=="starlette-wrapper")};
  const cut=await trace(modified);
  assert.equal(cut.find(x=>x.id==="fastapi-testclient").state,"unknown");
  const revised=await trace({...specimen,change:{...specimen.change,removed:["unrelated"]}});
  assert.equal(revised.filter(x=>x.state==="first").length,0);
});

test("measured runtime isolates HTTPX; beats warnings and package reachability for this cohort",async()=>{
  const plan=await trace(specimen);
  const {metrics,rows}=workflowResults(plan,outcomes,specimen);
  assert.equal(rows.length,10);
  assert.deepEqual(metrics,{
    graph:{caught:6,missed:0,extra:0,passedUnflagged:4,unknown:0},
    reach:{caught:6,missed:0,extra:4,passedUnflagged:0,unknown:0},
    warnings:{caught:4,missed:2,extra:0,passedUnflagged:4,unknown:0}
  });
  for (const row of rows.filter(x=>x.failed)) {
    assert.match(row.error,/^TypeError: (Async)?Client.__init__\(\) got an unexpected keyword argument '(app|proxies)'$/);
    assert.ok(row.error.endsWith("'"+row.match+"'"));
  }
  const other=structuredClone(outcomes);
  other.target.versions.starlette="0.37.2";
  assert.throws(()=>workflowResults(plan,other,specimen),/only HTTPX/);
  const missing=structuredClone(outcomes);
  delete missing.target.workflows["fastapi-asgi"];
  assert.equal(workflowResults(plan,missing,specimen).metrics.graph.unknown,1);
});
