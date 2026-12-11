import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import inputs from "../demo-browser/runtime-inputs.mjs";
import probes from "../demo-browser/runtime-probes.mjs";
import capture from "../demo-browser/closure-inputs.mjs";
import intervention from "../demo-browser/closure-outcomes.mjs";
import { addObservedImports, assessRepair, predictRepair } from "../demo-browser/closure.mjs";
import { compareRuntime } from "../demo-browser/runtime-benchmark.mjs";

const source=(name)=>JSON.parse(readFileSync(new URL("../benchmark/numpy/"+name+".json",import.meta.url),"utf8"));
initSync({module:readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm",import.meta.url))});

test("baseline import evidence repairs the Patsy miss and the later observed pandas change restores three imports",()=>{
  assert.deepEqual(capture,source("import-trace"));
  assert.deepEqual(intervention,source("intervention"));
  const db=new RelateDb();
  try {
    const p=predictRepair(db,inputs,capture);
    const patsy=p.trace.find(r=>r.id==="patsy");
    assert.equal(patsy.review,true);
    assert.deepEqual(patsy.route.map(r=>r.name),["patsy","pandas","numpy"]);
    assert.match(patsy.route[0].basis,/Observed import/);
    assert.match(patsy.route[1].basis,/Declared/);
    assert.deepEqual(compareRuntime(p.trace,probes).metrics.graph,
      {caught:12,missed:0,extraReview:1,cleared:3,unresolved:0});
    assert.equal(p.affected.length,5);
    const results=assessRepair(p,probes[1],intervention);
    assert.deepEqual(results.filter(x=>x.state==="recovered").map(x=>x.id).sort(),["pandas","patsy","xarray"]);
    assert.deepEqual(results.filter(x=>x.affected && x.state==="still-failing").map(x=>x.id).sort(),["seaborn","statsmodels"]);
    assert.ok(results.filter(x=>x.state==="recovered").every(x=>x.affected));
    assert.throws(()=>addObservedImports(inputs,{...capture,numpy:"2.0.0"}),/Wrong baseline/);
    const absent=structuredClone(intervention);
    delete absent.imports.patsy;
    assert.equal(assessRepair(p,probes[1],absent).find(x=>x.id==="patsy").state,"unresolved");
  } finally { db.free(); }
});
