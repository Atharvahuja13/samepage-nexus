import { evaluateCapsule, traceCapsule } from "./capsule.mjs";

const example={
  format:"nexus-retest/v1",change:"Switch the pilot from last month’s planning sheet to this month’s template",target:"template",
  nodes:[{id:"template",title:"Pilot template"},{id:"onboarding",title:"Onboarding instructions"},{id:"handoff",title:"Week-one handoff"},
    {id:"badges",title:"Visitor badge artwork"}],
  edges:[{from:"onboarding",to:"template",source:"The onboarding steps refer to section names in the template."},
    {from:"handoff",to:"onboarding",source:"The handoff checklist requires a completed onboarding walkthrough."}]
};

export function mountRetestCapsule(createDb) {
  const by=(id)=>document.getElementById("capsule-"+id);
  const node=(tag,value)=>{const el=document.createElement(tag);if(value)el.textContent=value;return el;};
  let active, run=0;
  const save=(name,data)=>{
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const a=node("a");a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const render=(plan, results)=>{
    const models=results?.reviewed||plan.records;
    const titles={pass:"Reported pass",fail:"Reported fail",unknown:"Needs evidence"};
    by("output").replaceChildren(...models.map(r=>{
      const card=node("article");card.className="item";
      card.append(node("h3",r.title),node("p",r.path.join(" → ")),
        ...r.sources.map(x=>node("p",x)),node("p",titles[r.status]||"Needs evidence"));
      if (r.priority==="first") card.insertBefore(node("p","Retest first · uses "+r.matchedFeature),card.children[1]);
      if (r.priority==="additional") card.insertBefore(node("p","Additional check · no matched feature in known paths"),card.children[1]);
      if (r.evidence) card.append(node("p",r.evidence));
      return card;
    }));
    const s=results?.summary;
    const supplements=(plan.pathLimitReached?" The graph reached its five-step limit. Longer paths were not checked.":"")+
      (plan.outside.length?" No path found in this case: "+plan.outside.join(", ")+".":"");
    by("status").textContent=(s?`${s.pass} reported pass · ${s.fail} reported fail · ${s.unknown} still need evidence.`:
      `${plan.records.length} records need a retest. Results must match the exact case.`)+supplements;
  };
  const read=async(f)=>{
    if (!f || f.size>64*1024) throw Error("Choose one JSON file under 64 KiB.");
    return JSON.parse(await f.text());
  };
  function startCase() {
    active=null;
    by("checklist").disabled=by("results").disabled=true;
    by("output").replaceChildren();
    by("status").textContent="Reading the case…";
    return ++run;
  }
  async function loadCase(input) {
    const serial=startCase();
    const data=await input();
    if (serial!==run) return;
    const db=createDb();
    try {
      const x=await traceCapsule(db,data);
      if (serial!==run) return;
      active=x; render(x);
      by("checklist").disabled=by("results").disabled=false;
    } finally { db.free(); }
  }
  function showCase(input) {
    const promise=loadCase(input), started=run;
    promise.catch(error=>{if (started===run) by("status").textContent=error.message;});
  }
  by("case").disabled=by("sample").disabled=by("sample-template").disabled=false;
  by("sample-template").addEventListener("click",()=>save("nexus-example-case.json",example));
  by("sample").addEventListener("click",()=>showCase(()=>example));
  const cloud=by("cloud");
  if (cloud && location.protocol === "https:") {
    cloud.hidden=false;
    cloud.addEventListener("click",()=>showCase(async ()=>{
      const response=await fetch("/api/demo-case",{credentials:"omit",redirect:"error",signal:AbortSignal.timeout(5000)});
      if (!response.ok) throw Error("Cloud sample unavailable. Try the built-in case.");
      return response.json();
    }));
  }
  by("case").addEventListener("change",e=>{
    const file=e.target.files[0]; e.target.value="";
    if (file) showCase(()=>read(file));
  });
  by("checklist").addEventListener("click",()=>{
    if (active) save("nexus-retest-checklist.json",{format:"nexus-results/v1",caseSha256:active.signature,
      results:active.records.map(({id})=>({id,status:"unknown",evidence:""}))});
  });
  by("results").addEventListener("change",async e=>{
    const file=e.target.files[0], plan=active; e.target.value="";
    if (file&&plan) try {
      const data=await read(file);
      if (active===plan) render(plan,evaluateCapsule(plan,data));
    } catch(error) {if (active===plan) by("status").textContent=error.message;}
  });
}
