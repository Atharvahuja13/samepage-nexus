import { traceCapsule } from "./capsule.mjs";

export async function observedPlan(db, report, manifest) {
  const plan=await traceCapsule(db,report.case);
  const records=new Map(plan.records.map(r=>[r.id,r]));
  return manifest.map(({id,title})=>{
    const record=records.get(id), observed=report.observations[id];
    if (!observed || (record && observed.status!=="observed") ||
        (record?.priority==="first")!==Boolean(observed.matched.length)) throw Error("Inconsistent capture.");
    return {id,title,priority:record?.priority??"unknown",observed:observed.status,matched:observed.matched,
      sources:record?.sources??[]};
  });
}

export function compareObserved(plan, observed, runs) {
  const {old,next}=runs;
  const touched=Object.keys(old.versions).filter(key=>old.versions[key]!==next.versions[key]);
  if (touched.length!==1 || touched[0]!==runs.changedPackage ||
      Object.keys(old.versions).length!==Object.keys(next.versions).length)
    throw Error("Paired replay must change just the stated package.");
  const keywords=[...new Set(observed.removed.map(([,name])=>name))];
  const rows=plan.map(flow=>{
    const before=old.workflows[flow.id], after=next.workflows[flow.id];
    const usable=before?.passed===true&&typeof after?.passed==="boolean";
    const reported=before?.warnings?.some(w=>{
      const words=w.toLowerCase().match(/[a-z_][a-z_0-9]*/g)??[];
      return (words.includes("deprecated")||/will be removed/i.test(w))&&keywords.some(key=>words.includes(key));
    })??false;
    return {...flow,usable,failed:usable&&!after.passed,reported,error:after?.error??null};
  });
  const scores={};
  for (const [name,predicate] of [
    ["observed",r=>r.priority==="first"],["reachable",r=>r.observed==="observed"],["warnings",r=>r.reported]
  ]) {
    const m={caught:0,missed:0,extra:0,unknown:0};
    for (const r of rows) {
      if (!r.usable) m.unknown++;
      else if (r.failed) m[predicate(r)?"caught":"missed"]++;
      else if (predicate(r)) m.extra++;
    }
    scores[name]=m;
  }
  return {rows,scores};
}
