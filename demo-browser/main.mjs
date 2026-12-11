import init, { RelateDb } from "./engine/relate.js";
import { openReviewLab, TRACE } from "./graph.mjs";
import { RULE } from "./fixture.mjs";
import { mountPublicCase } from "./public-case-ui.mjs";
import { mountRuntimeTrial } from "./runtime-ui.mjs";
import { mountRepairClosure } from "./closure-ui.mjs";
import { mountRetestCapsule } from "./capsule-ui.mjs";
import { mountWorkflowTrial } from "./workflow-ui.mjs";
import { mountObservedTrial } from "./observed-ui.mjs";
import { MAX_PROOF_BYTES, exerciseStaleReview, proofPacket, trace, verifyPacket } from "./replay.mjs";

const id = (value) => document.getElementById(value);
const text = (tag, value, className) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = value;
  return el;
};
const badge = (label, state) => {
  const el = text("span", label, "badge");
  el.dataset.state = state;
  return el;
};
const labels = { rework: "Needs rework", review: "Evidence missing", connected: "No known rework", unrelated: "Not connected" };
const hints = {
  rework: "Confirmed evidence conflicts with the proposed decision.",
  review: "A relationship is recorded, but the proof is incomplete. Ask the owner before claiming impact.",
  connected: "The rule is connected, but the evidence does not require a change to this task.",
  unrelated: "No downstream path connects this work to the rule."
};
let db, lab, report = null, eventLog = [];

function announce(msg, error = false) {
  id("review-status").textContent = msg;
  id("review-status").dataset.error = String(error);
}
function state() {
  const { version, value } = lab.revision();
  id("current").textContent = `V${version} · ${value}`;
  id("commit").disabled = !report || report.version !== version || report.value === value;
  id("stale").disabled = version < 2;
  renderReviews();
}
function renderReviews() {
  const target = id("reviews");
  const actor = id("actor").value;
  target.replaceChildren();
  for (const review of lab.reviews()) {
    const proof = JSON.parse(review.proof);
    const item = text("article", "", "item");
    const head = text("div", "", "item-header");
    head.append(text("h3", proof.title), badge(review.status === "superseded" ? "Superseded" : review.status === "acknowledged" ? "Acknowledged" : "Pending", review.status));
    item.append(head, text("small", `${review.owner} · Revision ${review.version}`));
    const details = text("details", "", "proof");
    details.append(text("summary", "Review saved evidence"), text("p", [...proof.path].reverse().join(" → "), "path"));
    proof.evidence.filter(Boolean).forEach((p) => details.append(text("p", p)));
    item.append(details);
    if (review.status === "pending") {
      const btn = text("button", actor === review.owner ? "Acknowledge this revision" : `Awaiting ${review.owner}`, "secondary");
      btn.type = "button";
      btn.disabled = actor !== review.owner;
      btn.addEventListener("click", () => {
        try {
          const result = lab.acknowledge(review.id, actor, review.version);
          eventLog.push({ kind: "acknowledge", revision: review.version, owner: actor, review: review.id, receipt: result.id });
          announce(`${actor} acknowledged revision ${review.version}. Receipt ${result.id} recorded in Relate.`);
          renderReviews();
        } catch (err) { announce(err.message, true); }
      });
      item.append(btn);
    }
    target.append(item);
  }
}
function renderReport() {
  if (!report) {
    id("counts").replaceChildren();
    id("results").replaceChildren(text("p", "Trace the proposal to see how the rule reaches each task.", "empty"));
    id("baseline").hidden = id("cypher-box").hidden = true;
    return;
  }
  id("counts").replaceChildren();
  for (const [k, label] of Object.entries(labels)) {
    const box = text("span", "", "metric");
    box.append(text("strong", String(report.rows.filter((x) => x.state === k).length)), document.createTextNode(label));
    id("counts").append(box);
  }
  id("results").replaceChildren();
  const priority = Object.keys(labels);
  for (const result of [...report.rows].sort((a,b) => priority.indexOf(a.state)-priority.indexOf(b.state))) {
    const item = text("article", "", "item");
    const head = text("div", "", "item-header");
    head.append(text("h3", result.title), badge(labels[result.state], result.state));
    item.append(head, text("p", `${result.owner} · ${result.hops ? result.hops + (result.hops===1 ? " hop" : " hops") : "No path"} · ${hints[result.state]}`));
    if (result.path.length) item.append(text("p", [...result.path].reverse().join(" → "), "path"));
    if (result.evidence.some(Boolean)) {
      const details = text("details", "");
      details.append(text("summary", "Show source and team evidence"), text("p", `Public rule: “${RULE.quote}”`));
      result.evidence.filter(Boolean).forEach((p) => details.append(text("p", p)));
      item.append(details);
    }
    id("results").append(item);
  }
  const tb = id("baselines");
  tb.replaceChildren();
  for (const [k,name] of [["graph","Relate + evidence"],["reach","Reachability only"],["phrase","Exact keyword phrase"]]) {
    const r = document.createElement("tr");
    r.append(text("th",name),...["tp","fp","fn"].map((x)=>text("td",String(report.compare[k][x]))));
    tb.append(r);
  }
  id("baseline").hidden = id("cypher-box").hidden = false;
  id("cypher").textContent = TRACE;
}
function reset() {
  db?.free();
  db = new RelateDb();
  lab = openReviewLab(db);
  report = null;
  eventLog = [];
  id("proposal").value = RULE.after;
  id("actor").value = "Maya";
  renderReport();
  state();
  announce("");
  id("replay-status").textContent = "";
  id("replay-file").value = "";
}
async function start() {
  try {
    await init();
    reset();
    mountPublicCase(() => new RelateDb());
    mountRuntimeTrial(() => new RelateDb());
    mountRepairClosure(() => new RelateDb());
    mountRetestCapsule(() => new RelateDb());
    mountWorkflowTrial(() => new RelateDb());
    mountObservedTrial(() => new RelateDb());
    id("runtime").lastChild.nodeValue = " Relate WASM 1.6.0";
    id("runtime").dataset.live = "true";
    for (const k of ["proposal","trace","actor","export","reset","replay-file"]) id(k).disabled = false;
  } catch (err) {
    id("runtime").lastChild.nodeValue = " Relate could not start";
    id("results").replaceChildren(text("p", "The live graph could not load. Refresh on a connection that can fetch the WASM asset.", "empty"));
    announce(`Demo did not start: ${err.message}`, true);
  }
}
id("trace").addEventListener("click", () => {
  try {
    const value = id("proposal").value;
    report = trace(lab, value);
    eventLog.push({ kind: "trace", proposed: value, from: report.version, baseline: report.compare });
    renderReport();
    state();
  } catch (err) { announce(err.message, true); }
});
id("proposal").addEventListener("change", () => { if (report) eventLog.push({ kind: "clear" }); report = null; renderReport(); state(); });
id("commit").addEventListener("click", () => {
  try {
    const r = lab.apply(report.value, report.version);
    eventLog.push({ kind: "apply", version: r.version, ownerReviews: r.created });
    state();
    announce(`Revision ${r.version} applied. ${r.created} owner review${r.created===1?"":"s"} opened.`);
  } catch (err) { announce(err.message, true); }
});
id("actor").addEventListener("change", renderReviews);
id("stale").addEventListener("click", () => {
  try {
    const reason = exerciseStaleReview(lab);
    eventLog.push({ kind: "stale refused", version: 1, reason });
    announce(`Refused: ${reason}`, true);
  } catch (err) { announce(err.message, true); }
});
id("export").addEventListener("click", () => {
  let blob;
  try {
    blob = new Blob([JSON.stringify(proofPacket(lab, report, eventLog),null,2)],{type:"application/json"});
    if (blob.size > MAX_PROOF_BYTES) throw new Error("Proof file is too large. Reset to record a shorter run.");
  } catch (err) { announce(err.message, true); return; }
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = "samepage-nexus-review-proof.json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});
id("replay-file").addEventListener("change", async (ev) => {
  const file = ev.target.files[0];
  if (!file) return;
  const status = id("replay-status");
  try {
    if (file.size > MAX_PROOF_BYTES) throw new Error("Choose a proof file under 512 KiB.");
    const result = verifyPacket(JSON.parse(await file.text()), () => new RelateDb());
    status.dataset.error = "false";
    status.textContent = `Replay matched in a fresh Relate graph: revision ${result.version}, ${result.steps} actions, ${result.receipts} owner receipts. Your current lab was not changed.`;
  } catch (err) {
    status.dataset.error = "true";
    status.textContent = `Replay refused: ${err.message}`;
  } finally { ev.target.value = ""; }
});
id("reset").addEventListener("click", reset);
start();
