import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import { evaluateCapsule,normalizeCapsule,traceCapsule } from "../demo-browser/capsule.mjs";

const example={format:"nexus-retest/v1",change:"New rule",target:"rule",nodes:[
  {id:"rule",title:"Rule"},{id:"walk",title:"Walkthrough"},{id:"demo",title:"Demo"},{id:"logo",title:"Logo"}],
  edges:[{from:"walk",to:"rule",source:"The test references the rule."},{from:"demo",to:"walk",source:"The demo depends on the walkthrough."}]};
initSync({module:readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm",import.meta.url))});
async function graph(input) {
  const db=new RelateDb();
  try {return await traceCapsule(db,input);}finally{db.free();}
}

test("arbitrary cases use Relate and bind evidence to the actual revision",async()=>{
  const [a,b]=await Promise.all([graph(example),graph({...example,nodes:[...example.nodes].reverse()})]);
  assert.equal(a.signature,b.signature);
  assert.equal(a.records.length,3);
  assert.deepEqual(a.records.find(r=>r.id==="demo").path,["demo","walk","rule"]);
  assert.deepEqual(a.outside,["Logo"]);
  const v={format:"nexus-results/v1",caseSha256:a.signature,results:[{id:"rule",status:"pass",evidence:"Owner compared the final rule."},
    {id:"walk",status:"fail",evidence:"The new walkthrough omitted a step."}]};
  const score=evaluateCapsule(a,v);
  assert.deepEqual(score.summary,{pass:1,fail:1,unknown:1});
  assert.equal(score.coverage,"issues-found");
  const changed=await graph({...example,change:"Different rule"});
  assert.notEqual(changed.signature,a.signature);
  assert.throws(()=>evaluateCapsule(changed,v),/match this exact case/);
  assert.throws(()=>evaluateCapsule(a,{...v,results:[{id:"rule",status:"pass",evidence:" " }]}),/Invalid/);
  assert.throws(()=>normalizeCapsule({...example,edges:[...example.edges,example.edges[0]]}),/Duplicate/);
});

test("the five-step bound cannot be presented as closed coverage",async()=>{
  const nodes=Array.from({length:7},(_,i)=>({id:"n"+i,title:"Item "+i}));
  const caseData={...example,target:"n0",nodes,edges:nodes.slice(1).map((n,i)=>({from:n.id,to:nodes[i].id,source:"Documented link"}))};
  const p=await graph(caseData);
  assert.equal(p.pathLimitReached,true);
  const results=p.records.map(({id})=>({id,status:"pass",evidence:"Verified this record."}));
  assert.equal(evaluateCapsule(p,{format:"nexus-results/v1",caseSha256:p.signature,results}).coverage,"incomplete");
  assert.deepEqual(p.outside,["Item 6"]);
});

test("scoped cases prioritize the longer matching path, preserve other checks and bind their scope",async()=>{
  const v2={...example,format:"nexus-retest/v2",changedFeatures:["approval"],edges:[
    {from:"walk",to:"rule",source:"The walkthrough uses the new approval flow.",feature:"approval"},
    {from:"demo",to:"walk",source:"Demo includes a walkthrough.",feature:"visibility"},
    {from:"demo",to:"rule",source:"Demo documents the old visibility label.",feature:"visibility"},
    {from:"logo",to:"rule",source:"Logo is attached to the rule; usage is not mapped."}
  ]};
  const p=await graph(v2);
  assert.deepEqual(p.records.map(x=>[x.id,x.priority]),[["rule","change-target"],["demo","first"],["walk","first"],["logo","additional"]]);
  const result=p.records.find(x=>x.id==="demo");
  assert.deepEqual(result.path,["demo","walk","rule"]);
  assert.equal(result.matchedFeature,"approval");
  const reordered=await graph({...v2,edges:[...v2.edges].reverse()});
  assert.equal(reordered.signature,p.signature);
  const changed=await graph({...v2,changedFeatures:["visibility"]});
  assert.notEqual(changed.signature,p.signature);
  assert.throws(()=>evaluateCapsule(changed,{format:"nexus-results/v1",caseSha256:p.signature,results:[]}),/exact case/);
  assert.equal(evaluateCapsule(p,{format:"nexus-results/v1",caseSha256:p.signature,results:[]}).summary.unknown,4);
  assert.throws(()=>normalizeCapsule({...v2,changedFeatures:["approval","approval"]}),/distinct/);
});
