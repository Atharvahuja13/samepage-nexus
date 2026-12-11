import { RULE } from "./fixture.mjs";
import { openReviewLab } from "./graph.mjs";

const FORMAT = "samepage-nexus-review-proof";
const SCENARIO = "public-repository-topic-2026-11-13";
export const MAX_PROOF_BYTES = 512 * 1024;
const MAX_STEPS = 200;

export function trace(lab, value) {
  return { value, version: lab.revision().version, rows: lab.analyze(value), compare: lab.compare(value) };
}
export function exerciseStaleReview(lab) {
  if (lab.revision().version < 2) throw new Error("Apply a revision before testing stale acknowledgements.");
  try {
    lab.acknowledge("tag-v1", "Maya", 1);
  } catch (err) { return err.message; }
  throw new Error("The old receipt was accepted. The guard did not run.");
}
export function proofPacket(lab, proposal, steps) {
  if (steps.length > MAX_STEPS) throw new Error("The demo replay holds up to 200 actions. Reset to record a shorter run.");
  return {
    format: FORMAT, version: 1, scenario: SCENARIO, source: RULE,
    current: lab.revision(), proposal, reviews: lab.reviews(), receipts: lab.allReceipts(), steps,
    limitations: "Reproducible illustrative scenario only. The receipt is not a signature or evidence of a real person’s approval."
  };
}
// Compare only serialized data. The packet does not supply Cypher, graph data, or code.
function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object" || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}
export function verifyPacket(packet, createDb) {
  if (!packet || packet.format !== FORMAT || packet.version !== 1 || packet.scenario !== SCENARIO
      || !Array.isArray(packet.steps) || packet.steps.length > MAX_STEPS) {
    throw new Error("Choose a v1 proof JSON saved by this review lab.");
  }
  const db = createDb();
  try {
    const lab = openReviewLab(db);
    const replayed = [];
    let report = null;
    for (const [i, step] of packet.steps.entries()) {
      let action;
      try {
        switch (step?.kind) {
          case "trace":
            report = trace(lab, step.proposed);
            action = { kind: "trace", proposed: report.value, from: report.version, baseline: report.compare };
            break;
          case "clear":
            report = null;
            action = { kind: "clear" };
            break;
          case "apply": {
            if (!report) throw new Error("No proposal was traced.");
            const r = lab.apply(report.value, report.version);
            action = { kind: "apply", version: r.version, ownerReviews: r.created };
            break;
          }
          case "stale refused":
            action = { kind: "stale refused", version: 1, reason: exerciseStaleReview(lab) };
            break;
          case "acknowledge": {
            const r = lab.acknowledge(step.review, step.owner, step.revision);
            action = { kind: "acknowledge", revision: step.revision, owner: step.owner, review: step.review, receipt: r.id };
            break;
          }
          default: throw new Error("Unrecognized action.");
        }
      } catch (e) { throw new Error(`Action ${i+1} could not be replayed: ${e.message}`); }
      if (!same(action, step)) throw new Error(`Action ${i+1} reports a result that does not match Relate.`);
      replayed.push(action);
    }
    const audited = proofPacket(lab, report, replayed);
    for (const k of ["source", "current", "proposal", "reviews", "receipts", "limitations"]) {
      if (!same(audited[k], packet[k])) throw new Error(`Saved ${k} do not match the replayed graph.`);
    }
    return { version: audited.current.version, steps: replayed.length, receipts: audited.receipts.length };
  } finally { db.free(); }
}
