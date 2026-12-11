import inputs from "./runtime-inputs.mjs";
import prior from "./runtime-probes.mjs";
import capture from "./closure-inputs.mjs";
import intervention from "./closure-outcomes.mjs";
import { compareRuntime } from "./runtime-benchmark.mjs";
import { FIX_TRACE, assessRepair, predictRepair } from "./closure.mjs";

export function mountRepairClosure(createDb) {
  const by=(id)=>document.getElementById("closure-"+id);
  const el=(tag,value,cls)=>{
    const item=document.createElement(tag);
    if (value) item.textContent=value;
    if (cls) item.className=cls;
    return item;
  };
  const outcomesByState={["recovered"]:"Recovered",["still-failing"]:"Still fails",["passed-before"]:"Already imported",regression:"New failure",unresolved:"Probe unresolved"};
  let plan=null;
  by("trace").disabled=false;
  by("trace").addEventListener("click",()=>{
    let db;
    try {
      db=createDb();
      plan=predictRepair(db,inputs,capture);
      const patsy=plan.trace.find(x=>x.id==="patsy");
      const path=el("article",null,"item");
      path.append(el("h3","The dependency that metadata missed"),el("p",patsy.route.map(x=>x.name).join(" → "),"path"),
        ...patsy.route.filter(x=>x.basis).map(x=>el("p",x.basis+" · "+x.requirement)));
      by("plan").replaceChildren(path, el("p",`Retest pandas and ${plan.affected.length} linked packages. This identifies where to retest, not what will recover.`),
        ...plan.affected.map(p=>el("p",p.packages.join(" → ")+ " · "+p.basis.join(" → "),"path")));
      by("results").replaceChildren();
      by("status").textContent="Review list ready. No later outcomes were used to build it.";
      by("query").textContent=FIX_TRACE;
      by("query-details").hidden=false;
      by("results-trigger").disabled=false;
    } catch (error) { by("status").textContent="Could not trace the intervention: "+error.message; }
    finally { db?.free(); }
  });
  by("results-trigger").addEventListener("click",()=>{
    if (!plan) return;
    const rows=assessRepair(plan,prior[1],intervention);
    const performance=compareRuntime(plan.trace,prior).metrics.graph;
    const recovered=rows.filter(r=>r.state==="recovered");
    const still=rows.filter(r=>r.affected && r.state==="still-failing");
    by("status").textContent=`The added import evidence flagged ${performance.caught} of ${performance.caught+performance.missed} original failures, matching broad dependency tracing on this cohort. After changing pandas alone, ${recovered.length} imports recovered and ${still.length} linked imports still failed.`;
    by("results").replaceChildren(...rows.filter(r=>r.affected).map(r=>{
      const card=el("article",null,"item");
      card.append(el("h3",r.id),el("p",outcomesByState[r.state]),...(r.error?[el("p",r.error)]:[]));
      return card;
    }));
    by("results-trigger").disabled=true;
  });
}
