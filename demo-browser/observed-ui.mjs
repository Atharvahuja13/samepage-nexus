import { evidence, measured } from "./observed-data.mjs";
import { observedPlan, compareObserved } from "./observed-trial.mjs";

export function mountObservedTrial(createDb) {
  const by=(id)=>document.getElementById("observed-"+id);
  const el=(tag,text)=>{
    const n=document.createElement(tag);
    if (text) n.textContent=text;
    return n;
  };
  let plan, serial=0;
  for (const k of ["case","trace","save"]) by(k).disabled=false;
  function clear() {
    ++serial; plan=null;
    by("reveal").disabled=true;
    by("scores").hidden=true;
    by("status").textContent="";
    by("items").replaceChildren();
  }
  by("case").addEventListener("change",clear);
  by("trace").addEventListener("click",async()=>{
    clear();
    const key=by("case").value, current=serial;
    let db;
    try {
      db=createDb();
      const e=evidence[key];
      const findings=await observedPlan(db,e,e.workflows);
      if (current!==serial) return;
      plan={key,findings};
      const ordered={first:0,unknown:1,additional:2};
      by("items").replaceChildren(...[...findings].sort((a,b)=>ordered[a.priority]-ordered[b.priority]).map(r=>{
        const card=el("article");
        card.className="item";
        card.dataset.probe=r.id;
        const label=r.priority==="first"?"Retest first":r.priority==="additional"?"Additional check":
          r.observed==="probe-failed"?"Baseline probe failed; not classified":"No watched call observed; not classified";
        card.append(el("h3",r.title),el("p",label));
        if (r.matched.length) {
          const source=el("details");
          source.append(el("summary","See captured evidence"),...r.matched.map(x=>el("p",x)),...r.sources.map(x=>el("p",x)));
          card.append(source);
        }
        return card;
      }));
      const n=findings.filter(x=>x.priority==="first").length;
      const unclassified=findings.filter(x=>x.priority==="unknown").length;
      by("status").textContent=`${n} of ${findings.length} checks prioritized • ${unclassified} unclassified. Outcomes are separate.`;
      by("reveal").disabled=false;
    } catch(err) {
      if (current===serial) by("status").textContent=err.message;
    } finally { db?.free(); }
  });
  by("reveal").addEventListener("click",()=>{
    if (!plan) return;
    try {
      const {key,findings}=plan;
      const counters=compareObserved(findings,evidence[key],measured[key]);
      const methods={observed:"Observed changed keywords",reachable:"Every observed workflow",warnings:"Old-version warnings"};
      by("table").replaceChildren(...Object.entries(counters.scores).map(([id,s])=>{
        const tr=el("tr");
        const label=el("th",methods[id]);
        label.scope="row";
        tr.append(label,el("td",String(s.caught)),el("td",String(s.missed)),el("td",String(s.extra)));
        return tr;
      }));
      const s=counters.scores.observed;
      by("status").textContent=`${s.caught} of ${s.caught+s.missed} measured failures prioritized; ${s.extra} passing checks flagged.`;
      for (const r of counters.rows) {
        const card=by("items").querySelector(`[data-probe="${r.id}"]`);
        if (card) card.append(el("p",!r.usable?"Not scored":r.failed?r.error:
          r.priority==="unknown"?"Independent smoke check passed; trace coverage is still unknown.":"Smoke check passed on both versions."));
      }
      by("scores").hidden=false;
      by("reveal").disabled=true;
    } catch(err) { by("status").textContent=err.message; }
  });
  by("save").addEventListener("click",()=>{
    const key=by("case").value;
    const url=URL.createObjectURL(new Blob([JSON.stringify(evidence[key].case,null,2)],{type:"application/json"}));
    const a=el("a");
    a.href=url;
    a.download=`nexus-${key}-observed-case.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
}
