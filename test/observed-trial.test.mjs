import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import { evidence, measured } from "../demo-browser/observed-data.mjs";
import { compareObserved, observedPlan } from "../demo-browser/observed-trial.mjs";

initSync({module:readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm",import.meta.url))});
async function trace(key, capture=evidence[key]) {
  const db=new RelateDb();
  try { return await observedPlan(db,capture,capture.workflows); } finally { db.free(); }
}

test("old-version call captures locate the indirect FastAPI and OpenAI failures without a hand-built dependency map",async()=>{
  const key="httpx";
  const p=await trace(key);
  assert.ok(p.find(x=>x.id==="fastapi-testclient").sources.some(s=>s.includes("starlette.testclient")));
  assert.ok(p.find(x=>x.id==="sdk-sync-default").sources.some(s=>s.includes("openai._base_client")));
  assert.equal(p.find(x=>x.id==="sdk-sync-injected").priority,"additional");
  const results=compareObserved(p,evidence[key],measured[key]);
  assert.deepEqual(results.scores,{
    observed:{caught:6,missed:0,extra:0,unknown:0},reachable:{caught:6,missed:0,extra:4,unknown:0},
    warnings:{caught:4,missed:2,extra:0,unknown:0}
  });
});

test("same unmodified recorder applies to scikit-learn, ties the warnings baseline and leaves an unobserved path unknown",async()=>{
  const key="sklearn";
  const p=await trace(key);
  assert.equal(p.find(x=>x.id==="scaler").priority,"unknown");
  assert.ok(p.find(x=>x.id==="encoder-wrapper").sources.some(s=>s.includes("probes.old_factory")));
  const results=compareObserved(p,evidence[key],measured[key]);
  assert.deepEqual(results.scores,{
    observed:{caught:3,missed:0,extra:0,unknown:0},reachable:{caught:3,missed:0,extra:3,unknown:0},
    warnings:{caught:3,missed:0,extra:0,unknown:0}
  });
  const mismatched=structuredClone(measured[key]);
  mismatched.next.versions.numpy="2.0.0";
  assert.throws(()=>compareObserved(p,evidence[key],mismatched),/just the stated package/);
});

test("bad imports cannot silently claim real dependencies and unobserved records remain unclassified",async()=>{
  const key="sklearn";
  const changed=structuredClone(evidence[key]);
  changed.observations["encoder-legacy"]={status:"probe-failed",matched:[]};
  await assert.rejects(trace(key,changed),/Inconsistent capture/);
});
