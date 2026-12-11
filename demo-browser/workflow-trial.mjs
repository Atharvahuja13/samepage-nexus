import { traceCapsule } from "./capsule.mjs";

export function workflowCapsule(specimen) {
  const partById=new Map(specimen.nodes.map(n=>[n.id,n]));
  return {
    format:"nexus-retest/v2", change:specimen.change.title, target:specimen.change.target,
    changedFeatures:specimen.change.removed,
    nodes:[...specimen.nodes.map(({id,title})=>({id,title})),...specimen.flows.map(({id,title})=>({id,title}))],
    edges:[...specimen.links.map(([from,to,source])=>({from,to,source,
      feature:to===specimen.change.target ? partById.get(from)?.feature??null : null})),
    ...specimen.flows.map(w=>({from:w.id,to:w.uses,source:specimen.entrySources[w.id],feature:null}))]
  };
}

export async function workflowPlan(db, specimen) {
  const plan=await traceCapsule(db,workflowCapsule(specimen));
  const records=new Map(plan.records.map(row=>[row.id,row]));
  const titles=new Map([...specimen.nodes,...specimen.flows].map(x=>[x.id,x.title]));
  return specimen.flows.map(({id,title})=>{
    const r=records.get(id), match=r?.matchedFeature??null;
    return {id,title,reachable:!!r,match,
      state:match?"first":!r||plan.pathLimitReached?"unknown":"low",
      path:r?{names:r.path.map(x=>titles.get(x)),sources:r.sources}:null};
  });
}

function warningMatch(item, removed) {
  return Array.isArray(item?.warnings) && item.warnings.some(w =>
    typeof w==="string" && /deprecated/i.test(w) && removed.some(x=>w.includes("'"+x+"'")||w.includes("`"+x+"`"))
  );
}

export function workflowResults(plan,{baseline,target},specimen) {
  if (baseline.python!==target.python || baseline.platform!==target.platform ||
      baseline.versions.httpx!=="0.27.2" || target.versions.httpx!=="0.28.0" ||
      !Object.hasOwn(baseline.versions,specimen.change.target) ||
      Object.keys(baseline.versions).length!==Object.keys(target.versions).length ||
      Object.entries(baseline.versions).some(([name,v])=>name!=="httpx"&&target.versions[name]!==v)) {
    throw Error("Comparison must change only HTTPX, with the 0.27.2 → 0.28.0 locks.");
  }
  const rows=plan.map(p=>{
    const old=baseline.workflows[p.id], next=target.workflows[p.id];
    const known=old?.passed===true&&typeof next?.passed==="boolean";
    return {...p,known,failed:known&&!next.passed,error:next?.error??null,
      warned:warningMatch(old,specimen.change.removed)};
  });
  if (new Set(rows.map(r=>r.id)).size!==specimen.flows.length ||
      specimen.flows.some(x=>!rows.some(r=>r.id===x.id))) throw Error("The measurement must cover the planned workflows.");
  const metrics={};
  for (const [label, flagged] of [
    ["graph",x=>x.state==="first"], ["reach",x=>x.reachable], ["warnings",x=>x.warned]
  ]) {
    const m={caught:0,missed:0,extra:0,passedUnflagged:0,unknown:0};
    for (const row of rows) {
      if (!row.known) m.unknown++;
      else if (row.failed) m[flagged(row)?"caught":"missed"]++;
      else m[flagged(row)?"extra":"passedUnflagged"]++;
    }
    metrics[label]=m;
  }
  return {metrics,rows};
}
