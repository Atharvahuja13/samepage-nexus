import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import input from "../demo-browser/runtime-inputs.mjs";
import probes from "../demo-browser/runtime-probes.mjs";
import { compareRuntime, traceRuntime } from "../demo-browser/runtime-benchmark.mjs";

initSync({ module: readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm",import.meta.url)) });

test("held-separate import probes retain graph misses, declaration/runtime differences, and baselines", () => {
  const primary = JSON.parse(readFileSync(new URL("../benchmark/numpy/metadata.json",import.meta.url),"utf8"));
  const outcomes = JSON.parse(readFileSync(new URL("../benchmark/numpy/outcomes.json",import.meta.url),"utf8"));
  assert.deepEqual(input,primary);
  assert.deepEqual(probes,outcomes);
  const db = new RelateDb();
  try {
    const trace = traceRuntime(db, input);
    assert.equal(trace.length,16);
    const r = compareRuntime(trace,probes);
    assert.deepEqual(r.metrics,{
      graph:{ caught:11,missed:1,extraReview:1,cleared:3,unresolved:0 },
      direct:{ caught:6,missed:6,extraReview:1,cleared:3,unresolved:0 },
      reachability:{ caught:12,missed:0,extraReview:1,cleared:3,unresolved:0 },
    });
    const patsy=r.rows.find(x=>x.id==="patsy");
    assert.equal(patsy.linked,true);
    assert.equal(patsy.review,false);
    assert.equal(patsy.observed,"failed-on-2");
    assert.deepEqual(patsy.route.map(x=>x.name),["patsy","numpy"]);
    assert.equal(r.rows.find(x=>x.id==="streamlit").observed,"passed-both");
    const missing=structuredClone(probes);
    delete missing[1].imports.patsy;
    assert.equal(compareRuntime(trace,missing).metrics.graph.unresolved,1);
    assert.equal(compareRuntime(trace,missing).metrics.graph.missed,0);
  } finally { db.free(); }
});
