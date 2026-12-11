import specimen from "./workflow-inputs.mjs";
import outcomes from "./workflow-outcomes.mjs";
import { CAPSULE_QUERY } from "./capsule.mjs";
import { workflowCapsule, workflowPlan, workflowResults } from "./workflow-trial.mjs";

export function mountWorkflowTrial(createDb) {
  const by=(id)=>document.getElementById("workflow-"+id);
  let plan;
  const el=(tag,value,cls)=>{
    const n=document.createElement(tag);
    if (cls) n.className=cls;
    if (value) n.textContent=value;
    return n;
  };
  function sourceLink(url,title) {
    const a=el("a",title);
    a.href=url;
    a.target="_blank";
    a.rel="noopener noreferrer";
    return a;
  }
  by("trace").disabled=false;
  by("case").disabled=false;
  by("case").addEventListener("click",()=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(workflowCapsule(specimen),null,2)],{type:"application/json"}));
    const a=el("a");
    a.href=url;
    a.download="nexus-httpx-scoped-case.json";
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  by("trace").addEventListener("click",async()=>{
    let db;
    by("trace").disabled=by("reveal").disabled=true;
    by("scores").hidden=true;
    by("rows").replaceChildren();
    try {
      db=createDb();
      plan=await workflowPlan(db,specimen);
      by("rows").replaceChildren(...[...plan].sort((a,b)=>Number(b.state==="first")-Number(a.state==="first")).map(r=>{
        const card=el("article",null,"item");
        card.dataset.workflowId=r.id;
        const labels={first:`Retest first · removed ${r.match}`,low:"Additional check · no matched removal",unknown:"Coverage unknown"};
        card.append(el("h3",r.title),el("p",labels[r.state]));
        if (r.path) {
          const evidence=el("details");
          evidence.append(el("summary","Show call path and sources"),el("p",r.path.names.join(" → "),"path"));
          [...new Set(r.path.sources)].forEach((url,i)=>{
            const line=el("p"); line.append(sourceLink(url,`Source ${i+1} ↗`)); evidence.append(line);
          });
          card.append(evidence);
        }
        return card;
      }));
      by("status").textContent=`${plan.filter(x=>x.state==="first").length} of ${plan.length} checks prioritized from pinned source paths. No target results used.`;
      by("query").textContent=CAPSULE_QUERY;
      by("cypher").hidden=false;
      by("reveal").disabled=false;
    } catch(err) {
      by("status").textContent="Could not trace the workflow: "+err.message;
    } finally { db?.free(); by("trace").disabled=false; }
  });
  by("reveal").addEventListener("click",()=>{
    if (!plan) return;
    const result=workflowResults(plan,outcomes,specimen);
    const names={graph:"Nexus · source paths",reach:"Every linked workflow",warnings:"Old-version warnings"};
    by("table").replaceChildren(...Object.entries(result.metrics).map(([id,v])=>{
      const tr=el("tr");
      const head=el("th",names[id]);
      head.scope="row";
      tr.append(head,...["caught","missed","extra"].map(x=>el("td",String(v[x]))));
      return tr;
    }));
    const {caught,missed,extra}=result.metrics.graph;
    const {extra:reachExtra}=result.metrics.reach;
    const {missed:warningsMissed}=result.metrics.warnings;
    by("status").textContent=`Nexus caught ${caught} of ${caught+missed} failures with ${extra} passing checks flagged. Reachability flagged ${reachExtra} passing checks; warnings alone missed ${warningsMissed} failures.`;
    for (const r of result.rows) {
      const card=by("rows").querySelector(`[data-workflow-id="${r.id}"]`);
      card?.append(el("p",!r.known?"Not scored":r.failed?`Observed failure: ${r.error}`:"Passed the targeted check on both versions."));
    }
    by("scores").hidden=false;
    by("reveal").disabled=true;
  });
}
