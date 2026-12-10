import assert from "node:assert/strict";
import { describe, beforeEach, test } from "node:test";
import { ensureDemoSeed } from "../src/graph/seed.mjs";
import { openMemoryGraph } from "../src/graph/relate.mjs";
import {
  acknowledgeNotification,
  askGraph,
  changeDecision,
  createScenario,
  exportGraphPack,
  getHistory,
  importGraphPack,
  resolveContradiction,
  runRipple,
  scanContradictions
} from "../src/graph/service.mjs";
import { benchmarkCaseCount, contradictionCases, rippleCases } from "../scripts/benchmark-cases.mjs";

const decisionId = "decision-auth-v1";
let graph;

describe("graph intelligence on the Relate SDK", () => {
  beforeEach(() => {
    graph = openMemoryGraph();
    ensureDemoSeed(graph);
  });

  test("traverses incoming dependency edges from a changed decision and returns path evidence", () => {
    const directEdge = graph.connection.query(
      "MATCH (dependent:Task {id: $taskId})-[:DEPENDS_ON]->(decision:Decision {id: $decisionId}) RETURN count(*) AS count",
      { taskId: "task-callback-screen", decisionId }
    ).rows[0];
    const reversedEdge = graph.connection.query(
      "MATCH (decision:Decision {id: $decisionId})-[:DEPENDS_ON]->(dependent:Task {id: $taskId}) RETURN count(*) AS count",
      { taskId: "task-callback-screen", decisionId }
    ).rows[0];
    assert.equal(Number(directEdge.count), 1, "the dependent task points to its prerequisite decision");
    assert.equal(Number(reversedEdge.count), 0, "the graph must not encode that dependency in the opposite direction");

    const ripple = runRipple(graph, decisionId, "Passkey sign-in");
    const callback = ripple.impacts.find((impact) => impact.id === "task-callback-screen");
    const mobile = ripple.impacts.find((impact) => impact.id === "task-mobile-build");
    const qa = ripple.impacts.find((impact) => impact.id === "task-qa-freeze");
    assert.ok(callback, "a direct dependent task is included");
    assert.equal(callback.hops, 1);
    assert.ok(mobile, "a task reached through a dependent decision is included");
    assert.equal(mobile.hops, 2);
    assert.ok(qa, "a task reached through several graph relationships is included");
    assert.equal(qa.hops, 3);
    assert.ok(mobile.evidenceIds.includes("artifact-mobile"));
    assert.ok(ripple.evidence.some((artifact) => artifact.id === "artifact-mobile"));
    assert.ok(ripple.hiddenCount >= 2);

    const reverseImpact = runRipple(graph, "decision-callback-contract", "Different callback");
    assert.ok(reverseImpact.impacts.some((impact) => impact.id === "task-mobile-build"));
    assert.ok(!reverseImpact.impacts.some((impact) => impact.id === decisionId), "a prerequisite is not mislabeled as a downstream impact");
  });

  test("keeps missing path certainty unknown and prefers a better-evidenced equal-length route", () => {
    graph.connection.query(
      "MATCH (d:Decision {id: $decisionId}) CREATE (unknown:Task {id: 'task-unknown-certainty', title: 'Unverified work'})-[:DEPENDS_ON]->(d)",
      { decisionId }
    );
    graph.connection.query(
      "MATCH (d:Decision {id: $decisionId}) CREATE (left:Assumption {id: 'assumption-inferred-route', title: 'Recorded assumption'}), (right:Assumption {id: 'assumption-unknown-route', title: 'Unverified assumption'}), (shared:Task {id: 'task-shared-certainty-route', title: 'Shared work'}), (left)-[:ASSUMES {certainty: 'inferred', confidence: 0.72}]->(d), (right)-[:ASSUMES]->(d), (shared)-[:DEPENDS_ON {certainty: 'inferred'}]->(left), (shared)-[:DEPENDS_ON]->(right)",
      { decisionId }
    );

    const ripple = runRipple(graph, decisionId, "Passkey sign-in");
    const unknown = ripple.impacts.find((impact) => impact.id === "task-unknown-certainty");
    const shared = ripple.impacts.find((impact) => impact.id === "task-shared-certainty-route");

    assert.equal(unknown.certainty, "unknown");
    assert.equal(unknown.confidence, null, "missing confidence metadata is not silently treated as 1.0");
    assert.equal(unknown.impactState, "verify");
    assert.equal(shared.certainty, "inferred");
    assert.ok(shared.path.some((item) => item.id === "assumption-inferred-route"));
    assert.ok(!shared.path.some((item) => item.id === "assumption-unknown-route"));
  });

  test("records a changed decision as a version and preserves its downstream relationships", () => {
    const original = runRipple(graph, decisionId, "Email magic link");
    const changed = changeDecision(graph, {
      decisionId,
      value: "Passkey sign-in",
      reason: "The pilot now requires phishing-resistant authentication.",
      actorName: "Ari Chen",
      actorUserId: "demo:person-ari"
    });

    assert.equal(changed.totalCount, original.totalCount);
    assert.ok(changed.impacts.some((impact) => impact.id === "task-mobile-build"));
    const rationale = graph.connection.query(
      "MATCH (artifact:Artifact)-[:EVIDENCES]->(decision:Decision {id: $id}) RETURN artifact",
      { id: changed.decision.id }
    ).rows[0]?.artifact.properties;
    assert.equal(rationale?.quote, "The pilot now requires phishing-resistant authentication.");
    const history = getHistory(graph, changed.decision.id);
    assert.equal(history.length, 2);
    assert.deepEqual(history.map((item) => item.properties.version).sort(), [1, 2]);
    const old = history.find((item) => item.id === decisionId);
    assert.equal(old.properties.status, "superseded");
    assert.equal(old.properties.current, false);
  });

  test("detects contradictory active decisions, resolves the pair, and stores acknowledgements", () => {
    const firstScan = scanContradictions(graph);
    const apiFreeze = firstScan.contradictions.find((item) => item.properties?.topicKey === "api-freeze");
    assert.ok(apiFreeze, "the two active API-freeze positions are surfaced");
    assert.equal(apiFreeze.properties.certainty, "inferred");
    assert.match(apiFreeze.properties.evidenceA, /Friday at 16:00/);
    assert.match(apiFreeze.properties.evidenceB, /through Monday/);

    const secondScan = scanContradictions(graph);
    assert.equal(secondScan.detected, 2, "the seed contains one decision-value conflict and one shared-commitment deadline conflict");
    assert.equal(secondScan.contradictions.filter((item) => item.properties?.topicKey === "api-freeze").length, 1, "repeated scans do not duplicate the same conflict");
    assert.equal(secondScan.contradictions.filter((item) => item.properties?.rule === "same_commitment_different_due_date").length, 1, "the task deadline contradiction is also persisted");

    const winnerId = apiFreeze.properties.decisionA;
    const loserId = apiFreeze.properties.decisionB;
    const resolved = resolveContradiction(graph, {
      contradictionId: apiFreeze.id,
      winningDecisionId: winnerId,
      note: "Freeze after partner review; QA will use the approved contract.",
      actorUserId: "demo:person-ari"
    });
    assert.equal(resolved.status, "resolved");

    const decisionRows = graph.connection.query(
      "MATCH (d:Decision) WHERE d.id = $winnerId OR d.id = $loserId RETURN d",
      { winnerId, loserId }
    ).rows;
    const decisions = decisionRows.map((row) => row.d.properties);
    assert.equal(decisions.find((item) => item.id === winnerId).current, true);
    assert.equal(decisions.find((item) => item.id === loserId).status, "superseded");

    const notificationRows = graph.connection.query("MATCH (n:Notification {kind: 'resolution'}) RETURN n").rows;
    assert.ok(notificationRows.length >= 1, "contributing people receive resolution notices");
    const notice = notificationRows[0].n.properties;
    const recipient = graph.connection.query(
      "MATCH (p:Person)-[:RECEIVES]->(n:Notification {id: $id}) RETURN p",
      { id: notice.id }
    ).rows[0]?.p.properties;
    assert.ok(recipient);
    const acknowledgement = acknowledgeNotification(graph, {
      notificationId: notice.id,
      userId: notice.userId,
      personId: recipient.id
    });
    assert.equal(acknowledgement.status, "acknowledged");
    const storedNotice = graph.connection.query("MATCH (n:Notification {id: $id}) RETURN n", { id: notice.id }).rows[0].n.properties;
    assert.equal(storedNotice.status, "acknowledged");
  });

  test("simulates an isolated alternate reality and compares its graph traversal", () => {
    const before = runRipple(graph, decisionId, "Email magic link");
    const scenario = createScenario(graph, {
      decisionId,
      value: "Passkey sign-in",
      name: "Passkeys for the pilot",
      reason: "Compare the work before changing the approved position.",
      actorUserId: "demo:person-ari",
      actorName: "Ari Chen"
    });
    const after = runRipple(graph, decisionId, "Email magic link");
    const branch = runRipple(graph, scenario.branchDecisionId, "Passkey sign-in");

    assert.equal(after.decision.properties.value, before.decision.properties.value, "the base decision stays untouched");
    assert.equal(after.totalCount, before.totalCount);
    assert.equal(scenario.baseline.totalCount, before.totalCount);
    assert.equal(scenario.alternative.totalCount, before.totalCount);
    assert.equal(branch.proposedValue, "Passkey sign-in");
    assert.ok(scenario.delta.alternativeRework > scenario.delta.baselineRework);
    const branchRow = graph.connection.query("MATCH (d:Decision {id: $id}) RETURN d", { id: scenario.branchDecisionId }).rows[0];
    assert.equal(branchRow.d.properties.status, "simulation");
    assert.equal(branchRow.d.properties.current, false);
  });

  test("answers project questions with bounded graph rules, traversed impacts, and evidence", () => {
    const rippleAnswer = askGraph(graph, "Authentication for the pilot: if we switch to passkey sign-in?");
    assert.equal(rippleAnswer.mode, "graph-rule");
    assert.equal(rippleAnswer.decision.id, decisionId);
    assert.equal(rippleAnswer.proposedValue, "passkey sign-in");
    assert.ok(rippleAnswer.impacts.some((impact) => impact.id === "task-mobile-build"));
    assert.ok(rippleAnswer.evidence.some((item) => item.id === "artifact-mobile"));
    assert.match(rippleAnswer.query, /<-\[:DEPENDS_ON\|ASSUMES\*1\.\.5\]/);

    const unsupported = askGraph(graph, "Who owns our billing migration?");
    assert.equal(unsupported.status, "abstained");
    assert.equal(unsupported.abstained, true, "unmatched questions must abstain instead of guessing a default decision");
    assert.equal(unsupported.decision ?? null, null);
    assert.deepEqual(unsupported.impacts ?? [], []);
    assert.deepEqual(unsupported.evidence ?? [], []);
    assert.deepEqual(unsupported.facts ?? [], []);
    assert.doesNotMatch(unsupported.answer, /Authentication for the pilot|Email magic link|connected work item/i);

    const genericDeadlineQuestion = askGraph(graph, "What are the two deadlines?");
    assert.equal(genericDeadlineQuestion.status, "abstained", "a general deadline question must not trigger a conflict scan");
    assert.deepEqual(genericDeadlineQuestion.evidence ?? [], []);
    assert.deepEqual(genericDeadlineQuestion.impacts ?? [], []);

    const ownerAnswer = askGraph(graph, "Who owns Ship the mobile pilot build?");
    assert.equal(ownerAnswer.status, "answered");
    assert.equal(ownerAnswer.abstained, false);
    assert.equal(ownerAnswer.decision ?? null, null, "owner lookup returns a task fact rather than an unrelated decision ripple");
    assert.deepEqual(ownerAnswer.impacts ?? [], []);
    const ownerFact = ownerAnswer.facts?.find((fact) => fact.taskId === "task-mobile-build");
    assert.ok(ownerFact, "the answer names the owner found through the actual Task ownership edge");
    assert.equal(ownerFact.taskTitle, "Ship the mobile pilot build");
    assert.equal(ownerFact.ownerPersonId, "person-priya");
    assert.equal(ownerFact.ownerName, "Priya Rao");
    assert.equal(ownerFact.relationship, "OWNS");
    assert.equal(ownerFact.certainty, "confirmed");
    assert.match(ownerAnswer.answer, /Priya Rao/);
    assert.match(ownerAnswer.query, /MATCH \(person:Person\)-\[:OWNS\]->\(work\)/);
    const actualOwner = graph.connection.query(
      "MATCH (person:Person {id: $personId})-[:OWNS]->(task:Task {id: $taskId}) RETURN count(*) AS count",
      { personId: "person-priya", taskId: "task-mobile-build" }
    ).rows[0];
    assert.equal(Number(actualOwner.count), 1, "the returned owner is backed by the stored Person-[:OWNS]->Task relationship");
    assert.deepEqual(ownerAnswer.evidence ?? [], [], "no source Artifact is linked to this OWNS edge, so the app must not invent a document quote");

    const conflictAnswer = askGraph(graph, "Which project deadlines contradict each other?");
    assert.equal(conflictAnswer.mode, "graph-rule");
    assert.ok(conflictAnswer.evidence.length >= 2);
    assert.ok(conflictAnswer.evidence.every((item) => item.certainty === "inferred"));
    assert.ok(conflictAnswer.evidence.some((item) => /Friday|Monday/.test(item.quoteA + item.quoteB)));
    assert.ok(conflictAnswer.evidence.some((item) => /Different deadlines/i.test(item.title)), "graph answers include the structured task deadline conflict");
  });

  test("exports and imports a bounded graph pack while retaining traversable relationships", () => {
    const pack = exportGraphPack(graph);
    assert.equal(pack.format, "samepage-nexus-graph-pack");
    assert.equal(pack.version, 1);
    assert.ok(pack.nodes.length > 0);
    assert.ok(pack.relationships.length > 0);

    const imported = openMemoryGraph();
    const result = importGraphPack(imported, pack);
    assert.equal(result.importedNodes, pack.nodes.length);
    assert.equal(result.importedRelationships, pack.relationships.length);
    const ripple = runRipple(imported, decisionId, "Passkey sign-in");
    assert.ok(ripple.impacts.some((impact) => impact.id === "task-mobile-build"));
    assert.throws(
      () => importGraphPack(imported, { format: "wrong-format", version: 1, nodes: [], relationships: [] }),
      (error) => error.status === 400
    );
  });

  test("keeps the published graph benchmark scenario count reproducible", () => {
    assert.ok(benchmarkCaseCount >= 30);
    assert.equal(benchmarkCaseCount, rippleCases.length + contradictionCases.length);
    assert.equal(new Set(rippleCases.map((item) => item.id)).size, rippleCases.length);
    assert.equal(new Set(contradictionCases.map((item) => item.id)).size, contradictionCases.length);
  });
});
