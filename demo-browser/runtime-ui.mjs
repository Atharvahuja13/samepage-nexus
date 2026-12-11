import inputs from "./runtime-inputs.mjs";
import observed from "./runtime-probes.mjs";
import { RUNTIME_TRACE, compareRuntime, traceRuntime } from "./runtime-benchmark.mjs";

export function mountRuntimeTrial(createDb) {
  const by = (id) => document.getElementById("wheel-" + id);
  const el = (tag, value, cls) => {
    const item = document.createElement(tag);
    if (value) item.textContent = value;
    if (cls) item.className = cls;
    return item;
  };
  const status = by("status");
  let prediction;
  by("trace").disabled = false;
  by("trace").addEventListener("click", () => {
    let db;
    try {
      db = createDb();
      prediction = traceRuntime(db, inputs);
      by("result").replaceChildren();
      by("cases").replaceChildren();
      by("outcome").disabled = false;
      by("query").textContent = RUNTIME_TRACE;
      by("query-details").hidden = false;
      status.textContent = `Relate found evidence to prioritize ${prediction.filter((r)=>r.review).length} of ${prediction.length} imports. ${prediction.filter((r)=>r.linked && !r.review).length} connected import has no cap or compiled-wheel evidence and still needs checking.`;
    } catch (err) { status.textContent = "Could not run Relate: " + err.message; }
    finally { db?.free(); }
  });
  by("outcome").addEventListener("click", () => {
    if (!prediction) return;
    const result = compareRuntime(prediction, observed);
    const cards = Object.entries({graph:"Nexus: cap or compiled wheel",direct:"Direct version caps only",reachability:"Review every graph connection"});
    by("result").replaceChildren(...cards.map(([key,label])=>{
      const m = result.metrics[key];
      const card = el("article",null,"item");
      card.append(el("h3",label),el("p",`${m.caught} caught · ${m.missed} missed · ${m.extraReview} flagged but imported · ${m.cleared} passed without a flag`));
      return card;
    }));
    const rank = (t) => t.observed==="failed-on-2" && !t.review ? 0 : t.observed==="passed-both" && t.review ? 1 : 2;
    by("cases").replaceChildren(...[...result.rows].sort((a,b)=>rank(a)-rank(b)).map((row)=>{
      const card = el("details",null,"item");
      const summary = el("summary",row.id+" "+row.version+" · "+(row.observed==="failed-on-2"?"Failed with NumPy 2.0":row.observed==="passed-both"?"Imported in both tests":"Unresolved probe"));
      card.append(summary,el("p", row.review ? "Nexus prioritized: "+row.cause : row.linked ? "Nexus did not prioritize. A connection was present, but it had neither kind of evidence required by this filter." : "Nexus found no path in the measured cohort."));
      if (row.error) card.append(el("p",row.error));
      if (row.route.length) {
        card.append(el("p",row.route.map(({name})=>name).join(" → "),"path"));
        const list = el("ul");
        for (const edge of row.route.filter(r=>r.url)) {
          const item = el("li");
          const link = el("a",edge.requirement);
          link.href=edge.url;
          link.rel="noopener noreferrer";
          link.target="_blank";
          item.append(link);list.append(item);
        }
        card.append(list);
      }
      return card;
    }));
    const graph = result.metrics.graph;
    status.textContent = `Nexus prioritized ${graph.caught} of ${graph.caught+graph.missed} failed imports. The broader graph caught more. Use the evidence to order reviews, not to declare every other package safe.`;
    by("outcome").disabled = true;
  });
}
