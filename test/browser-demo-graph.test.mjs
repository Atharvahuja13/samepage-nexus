import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import { RULE, expected } from "../demo-browser/fixture.mjs";
import { openReviewLab } from "../demo-browser/graph.mjs";
import { exerciseStaleReview, proofPacket, trace, verifyPacket } from "../demo-browser/replay.mjs";
initSync({ module: readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm",import.meta.url)) });

test("browser WASM distinguishes confirmed impact, missing proof, and unaffected records", () => {
  const db = new RelateDb();
  try {
    const lab = openReviewLab(db);
    for (const value of [RULE.before,RULE.after]) {
      const result = lab.analyze(value);
      for (const [state, ids] of Object.entries(expected[value])) {
        assert.deepEqual(result.filter((r) => r.state === state).map((r) => r.id).sort(), [...ids].sort());
      }
    }
    assert.equal(lab.analyze(RULE.after).find((a) => a.id === "handoff").hops,2);
    assert.deepEqual(lab.compare(RULE.after), {
      graph: { tp: 2, fp: 0, fn: 0 }, reach: { tp: 2, fp: 2, fn: 0 }, phrase: { tp: 1, fp: 2, fn: 1 }
    });
    assert.deepEqual(lab.revision(),{ version:1, value:RULE.before });
    assert.equal(lab.reviews().length,1);
  } finally { db.free(); }
});

test("browser WASM rejects wrong owners and stale revisions, records exact receipts once", () => {
  const db = new RelateDb();
  try {
    const lab = openReviewLab(db);
    assert.throws(() => lab.apply(RULE.after,0),/stale/);
    assert.deepEqual(lab.revision(),{ version:1,value:RULE.before });
    assert.deepEqual(lab.apply(RULE.after,1),{ version:2,created:2 });
    assert.throws(() => lab.acknowledge("tag-v1","Maya",1),/not the active revision/);
    assert.throws(() => lab.acknowledge("tag-v2","Daniel",2),/named owner/);
    assert.throws(() => lab.acknowledge("tag-v2","Maya",1),/No receipt/);
    assert.equal(lab.allReceipts().length,0);
    assert.equal(lab.acknowledge("tag-v2","Maya",2).alreadyRecorded,false);
    assert.equal(lab.acknowledge("tag-v2","Maya",2).alreadyRecorded,true);
    assert.deepEqual(lab.allReceipts(),[{ id:"ack-tag-v2",owner:"Maya",version:2,review:"tag-v2" }]);
    assert.equal(lab.reviews().find((r) => r.id==="tag-v1").status,"superseded");
    const saved = JSON.parse(lab.reviews().find((r) => r.id==="tag-v2").proof);
    assert.equal(saved.source,RULE.source);
    assert.equal(saved.path.at(-1),RULE.title);
    assert.equal(openReviewLab(db).reviews().length,3);
  } finally { db.free(); }
});

test("a fresh WASM graph reproduces a proof and refuses changed paths, receipts, and steps", () => {
  const db = new RelateDb();
  try {
    const lab = openReviewLab(db);
    const proposed = trace(lab, RULE.after);
    const applied = lab.apply(RULE.after, 1);
    const refusal = exerciseStaleReview(lab);
    const result = lab.acknowledge("tag-v2", "Maya", 2);
    const packet = JSON.parse(JSON.stringify(proofPacket(lab, proposed, [
      { kind: "trace", proposed: RULE.after, from: 1, baseline: proposed.compare },
      { kind: "apply", version: applied.version, ownerReviews: applied.created },
      { kind: "stale refused", version: 1, reason: refusal },
      { kind: "acknowledge", revision: 2, review: "tag-v2", receipt: result.id, owner: "Maya" },
    ])));
    const check = (candidate) => verifyPacket(candidate, () => new RelateDb());
    assert.deepEqual(check(packet), { version: 2, steps: 4, receipts: 1 });
    const changedPath = structuredClone(packet);
    changedPath.proposal.rows[0].path = ["Made-up dependency"];
    assert.throws(() => check(changedPath), /proposal do not match/);
    const changedReceipt = structuredClone(packet);
    changedReceipt.receipts[0].owner = "Daniel";
    assert.throws(() => check(changedReceipt), /receipts do not match/);
    const forgedStep = structuredClone(packet);
    forgedStep.steps[3].owner = "Daniel";
    assert.throws(() => check(forgedStep), /action 4.*named owner/i);
    const changedRevision = structuredClone(packet);
    changedRevision.steps[1].version = 3;
    assert.throws(() => check(changedRevision), /action 2.*does not match/i);
    assert.throws(() => check({ ...packet, steps: null }), /v1 proof JSON/);
    assert.deepEqual(lab.revision(), { version: 2, value: RULE.after });
    assert.equal(lab.allReceipts().length, 1);
  } finally { db.free(); }
});
