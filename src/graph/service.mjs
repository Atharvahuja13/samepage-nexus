import { createHash, randomUUID } from "node:crypto";
import { CYPHER, DECISION_RIPPLE_DIRECTION } from "./queries.mjs";
import { queryRows, queryOne, transact, graphFileInfo } from "./relate.mjs";

function props(entity) { return entity?.properties ?? {}; }
function isNode(value) { return value?.kind === "node"; }
function isRelationship(value) { return value?.kind === "relationship"; }

export function entityToJson(entity) {
  if (Array.isArray(entity)) return entity.map(entityToJson);
  if (entity === null || entity === undefined) return null;
  if (isNode(entity)) return { id: entity.properties?.id ?? entity.id, labels: entity.labels, properties: entity.properties };
  if (isRelationship(entity)) return {
    id: entity.id, type: entity.type, sourceId: entity.startId, targetId: entity.endId,
    properties: entity.properties
  };
  if (typeof entity === "bigint") return Number(entity);
  if (typeof entity === "object") {
    return Object.fromEntries(Object.entries(entity).map(([key, value]) => [key, entityToJson(value)]));
  }
  return entity;
}

function pathToJson(path) {
  const items = path.map((item) => {
    if (isNode(item)) return { kind: "node", id: item.properties?.id ?? item.id, labels: item.labels, title: item.properties?.title ?? item.properties?.name ?? item.properties?.value, properties: item.properties };
    if (isRelationship(item)) return { kind: "relationship", type: item.type, sourceId: item.startId, targetId: item.endId, properties: item.properties };
    return item;
  });
  return items;
}

function impactFromPath(path, proposedValue) {
  const items = pathToJson(path);
  const nodes = items.filter((item) => item?.kind === "node");
  const relationships = items.filter((item) => item?.kind === "relationship");
  const target = nodes.at(-1);
  const decisionEdge = relationships[0]?.properties ?? {};
  const relationshipCertainty = relationships.map((edge) =>
    ["confirmed", "inferred"].includes(edge.properties?.certainty) ? edge.properties.certainty : "unknown"
  );
  const certainty = relationshipCertainty.includes("unknown")
    ? "unknown"
    : relationshipCertainty.includes("inferred")
      ? "inferred"
      : relationshipCertainty.length
        ? "confirmed"
        : "unknown";
  const confidenceValues = relationships.map((edge) => edge.properties?.confidence);
  const hasCompleteConfidence = confidenceValues.length > 0 && confidenceValues.every((value) =>
    value !== null && value !== undefined && value !== "" &&
    Number.isFinite(Number(value)) && Number(value) >= 0 && Number(value) <= 1
  );
  const mismatch = typeof decisionEdge.expectedValue === "string" && decisionEdge.expectedValue !== proposedValue;
  const impactState = mismatch ? "rework" : certainty !== "confirmed" ? "verify" : "review";
  return {
    id: target?.id,
    title: target?.title ?? target?.properties?.value ?? target?.id,
    labels: target?.labels ?? [],
    properties: target?.properties ?? {},
    hops: Math.max(0, relationships.length),
    certainty,
    confidence: hasCompleteConfidence ? Math.min(...confidenceValues.map(Number)) : null,
    impactState,
    expectedValue: decisionEdge.expectedValue ?? null,
    evidenceIds: [...new Set(relationships.map((item) => item.properties?.evidenceId).filter(Boolean))],
    path: items
  };
}

export function runRipple(graph, decisionId, proposedValue) {
  const decisionRow = queryOne(graph, CYPHER.decisionById, { decisionId });
  if (!decisionRow) throw Object.assign(new Error("Decision not found"), { status: 404 });
  const decision = entityToJson(decisionRow.d);
  const value = proposedValue ?? props(decisionRow.d).value;
  const allResult = graph.connection.query(CYPHER.ripple, { decisionId });
  const directResult = graph.connection.query(CYPHER.directRipple, { decisionId });
  const byId = new Map();
  for (const row of allResult.rows) {
    const impact = impactFromPath(row.p, value);
    if (!impact.id) continue;
    const prior = byId.get(impact.id);
    const certaintyRank = { confirmed: 2, inferred: 1, unknown: 0 };
    if (!prior || impact.hops < prior.hops || (
      impact.hops === prior.hops && certaintyRank[impact.certainty] > certaintyRank[prior.certainty]
    )) byId.set(impact.id, impact);
  }
  const impacts = [...byId.values()].sort((a, b) => a.hops - b.hops || a.title.localeCompare(b.title));
  const directIds = new Set(directResult.rows.map((row) => pathToJson(row.p).filter((item) => item?.kind === "node").at(-1)?.id).filter(Boolean));
  const evidenceIds = [...new Set(impacts.flatMap((impact) => impact.evidenceIds))];
  const evidence = evidenceIds.flatMap((id) => {
    const row = queryOne(graph, "MATCH (a:Artifact {id: $id}) RETURN a", { id });
    return row ? [entityToJson(row.a)] : [];
  });
  const summary = allResult.consume();
  return {
    decision,
    proposedValue: value,
    impacts,
    evidence,
    directCount: directIds.size,
    totalCount: impacts.length,
    hiddenCount: impacts.filter((impact) => impact.hops > 1).length,
    reworkCount: impacts.filter((impact) => impact.impactState === "rework").length,
    inferredCount: impacts.filter((impact) => impact.certainty === "inferred").length,
    query: DECISION_RIPPLE_DIRECTION,
    elapsedMs: summary.elapsedMs
  };
}

export function getOverview(graph, currentUserId) {
  const project = queryOne(graph, "MATCH (p:Project) RETURN p")?.p;
  const decisions = queryRows(graph, CYPHER.currentDecisions).map((row) => entityToJson(row.d));
  const tasks = queryRows(graph, "MATCH (t:Task) RETURN t ORDER BY t.dueAt ASC").map((row) => entityToJson(row.t));
  const people = queryRows(graph, "MATCH (p:Person) RETURN p").map((row) => entityToJson(row.p));
  const contradictions = queryRows(graph, CYPHER.contradictionList).map((row) => entityToJson(row.c));
  const counts = queryRows(graph, CYPHER.graphCounts).map((row) => ({ label: row.label, count: Number(row.count) }));
  const notifications = queryRows(graph, CYPHER.notifications, { userId: currentUserId }).map(({ n, c, d }) => ({
    ...notificationSummary(n, d), contradiction: entityToJson(c)
  }));
  return {
    project: entityToJson(project), decisions, tasks, people, contradictions, counts, notifications,
    graph: graphFileInfo(graph)
  };
}

export function getMap(graph) {
  const nodes = queryRows(graph, CYPHER.graphNodes).map(({ n }) => {
    const node = entityToJson(n);
    if (!node.labels.includes("Notification")) return node;
    const { reviewProofJson, ...properties } = node.properties;
    return { ...node, properties };
  });
  const edges = queryRows(graph, CYPHER.graphEdges).map((row) => ({
    source: entityToJson(row.a)?.id, target: entityToJson(row.b)?.id,
    type: row.r?.type, properties: row.r?.properties ?? {}
  }));
  return { nodes, edges };
}

export function getHistory(graph, decisionId) {
  const current = queryOne(graph, CYPHER.decisionById, { decisionId });
  if (!current) throw Object.assign(new Error("Decision not found"), { status: 404 });
  const chainId = props(current.d).chainId;
  return queryRows(graph, CYPHER.history, { chainId }).map((row) => entityToJson(row.older));
}

function requiredText(value, label, min = 2, max = 500) {
  const text = String(value ?? "").trim();
  if (text.length < min || text.length > max) {
    throw Object.assign(new Error(`${label} must be between ${min} and ${max} characters.`), { status: 400 });
  }
  return text;
}

function topicKeyFrom(value) {
  return String(value ?? "").trim().toLowerCase().normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 64);
}

function validDueDate(value) {
  const dueAt = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueAt) || Number.isNaN(Date.parse(`${dueAt}T00:00:00Z`))) {
    throw Object.assign(new Error("Choose a valid due date."), { status: 400 });
  }
  return dueAt;
}

const TASK_STATUSES = new Set(["planned", "in_progress", "blocked", "done", "cancelled"]);

export function createDecision(graph, { title, topicKey, value, reason, evidenceText, actorName, actorUserId, personId }) {
  const cleanTitle = requiredText(title, "Decision title", 3, 100);
  const cleanValue = requiredText(value, "Decision value", 3, 240);
  const cleanTopicKey = topicKeyFrom(topicKey || cleanTitle);
  if (cleanTopicKey.length < 2) throw Object.assign(new Error("Add a short topic so related decisions can be compared."), { status: 400 });
  const cleanEvidence = requiredText(evidenceText, "Evidence note", 3, 500);
  const cleanReason = String(reason ?? "").trim().slice(0, 500) || cleanEvidence;
  const id = `decision-${randomUUID()}`;
  const artifactId = `artifact-${randomUUID()}`;
  const now = new Date().toISOString();
  transact(graph, (connection) => {
    connection.query("CREATE (d:Decision {id: $id, chainId: $id, title: $title, topicKey: $topicKey, value: $value, current: true, version: 1, status: 'proposed', updatedAt: $now, proposedBy: $actorName, actorUserId: $actorUserId, reason: $reason, quote: $evidence})", {
      id, title: cleanTitle, topicKey: cleanTopicKey, value: cleanValue, now,
      actorName: String(actorName ?? "Workspace member"), actorUserId, reason: cleanReason, evidence: cleanEvidence
    });
    connection.query("CREATE (a:Artifact {id: $artifactId, title: $title, kind: 'Decision evidence', date: $date, quote: $quote, author: $author, certainty: 'confirmed'})", {
      artifactId, title: `Evidence for ${cleanTitle}`, date: now.slice(0, 10), quote: cleanEvidence,
      author: String(actorName ?? "Workspace member")
    });
    connection.query("MATCH (a:Artifact {id: $artifactId}), (d:Decision {id: $decisionId}) CREATE (a)-[:EVIDENCES {certainty: 'confirmed'}]->(d)", { artifactId, decisionId: id });
    if (personId) connection.query("MATCH (p:Person {id: $personId}), (d:Decision {id: $decisionId}) CREATE (p)-[:PROPOSED {certainty: 'confirmed', evidenceId: $evidenceId}]->(d)", { personId, decisionId: id, evidenceId: artifactId });
  });
  return entityToJson(queryOne(graph, "MATCH (d:Decision {id: $id}) RETURN d", { id }).d);
}

export function approveDecision(graph, { decisionId, actorName, actorUserId, personId }) {
  const decisionRow = queryOne(graph, "MATCH (d:Decision {id: $id}) RETURN d", { id: decisionId });
  if (!decisionRow) throw Object.assign(new Error("Decision not found in this workspace."), { status: 404 });
  const decision = props(decisionRow.d);
  if (!decision.current || decision.status !== "proposed") {
    throw Object.assign(new Error("Only a current proposed decision can be approved."), { status: 409 });
  }
  const personRow = queryOne(graph, "MATCH (p:Person {id: $id}) RETURN p", { id: personId });
  if (!personRow) throw Object.assign(new Error("Approver is not a member of this workspace."), { status: 403 });
  const now = new Date().toISOString();
  transact(graph, (connection) => {
    connection.query("MATCH (d:Decision {id: $id}), (p:Person {id: $personId}) SET d.status = 'approved', d.approvedAt = $now, d.approvedBy = $actorName, d.approvedByUserId = $actorUserId CREATE (p)-[:APPROVED {approvedAt: $now, certainty: 'confirmed'}]->(d)", {
      id: decisionId, personId, now, actorName: String(actorName ?? "Workspace member"), actorUserId: actorUserId ?? null
    });
  });
  return entityToJson(queryOne(graph, "MATCH (d:Decision {id: $id}) RETURN d", { id: decisionId }).d);
}

export function createTask(graph, { title, dueAt, status = "planned", ownerPersonId, actorPersonId, dependsOnDecisionId, commitmentKey, evidenceText, actorName }) {
  const cleanTitle = requiredText(title, "Task title", 3, 120);
  const cleanDueAt = validDueDate(dueAt);
  if (!TASK_STATUSES.has(status)) throw Object.assign(new Error("Choose a valid task status."), { status: 400 });
  if (status === "cancelled") throw Object.assign(new Error("Create the task first, then cancel it from its active task row."), { status: 400 });
  if (!dependsOnDecisionId) throw Object.assign(new Error("Choose the decision this task depends on."), { status: 400 });
  const cleanCommitmentKey = topicKeyFrom(commitmentKey || cleanTitle);
  if (cleanCommitmentKey.length < 2) throw Object.assign(new Error("Add a short commitment name for this task."), { status: 400 });
  const decisionRow = queryOne(graph, "MATCH (d:Decision {id: $id, current: true}) RETURN d", { id: dependsOnDecisionId });
  if (!decisionRow) throw Object.assign(new Error("Choose an active decision in this workspace."), { status: 400 });
  const decision = props(decisionRow.d);
  const cleanEvidence = requiredText(evidenceText, "Evidence note", 3, 500);
  const assignedPersonId = ownerPersonId || actorPersonId;
  let owner = null;
  const ownerRow = assignedPersonId ? queryOne(graph, "MATCH (p:Person {id: $id}) RETURN p", { id: assignedPersonId }) : null;
  if (!ownerRow) throw Object.assign(new Error("Choose a teammate in this workspace."), { status: 400 });
  owner = props(ownerRow.p);
  const id = `task-${randomUUID()}`;
  const artifactId = `artifact-${randomUUID()}`;
  const now = new Date().toISOString();
  transact(graph, (connection) => {
    connection.query("CREATE (t:Task {id: $id, title: $title, dueAt: $dueAt, status: $status, owner: $owner, commitmentKey: $commitmentKey, createdAt: $now, updatedAt: $now})", {
      id, title: cleanTitle, dueAt: cleanDueAt, status, owner: owner.name ?? "Workspace member", commitmentKey: cleanCommitmentKey, now
    });
    connection.query("MATCH (t:Task {id: $taskId}), (d:Decision {id: $decisionId}) CREATE (t)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: $expectedValue, evidenceId: $evidenceId}]->(d)", {
      taskId: id, decisionId: dependsOnDecisionId, expectedValue: decision.value, evidenceId: artifactId
    });
    connection.query("CREATE (a:Artifact {id: $artifactId, title: $title, kind: 'Task dependency evidence', date: $date, quote: $quote, author: $author, certainty: 'confirmed'})", {
      artifactId, title: `Evidence for ${cleanTitle}`, date: now.slice(0, 10), quote: cleanEvidence,
      author: String(actorName ?? "Workspace member")
    });
    connection.query("MATCH (a:Artifact {id: $artifactId}), (t:Task {id: $taskId}) CREATE (a)-[:EVIDENCES {certainty: 'confirmed'}]->(t)", { artifactId, taskId: id });
    connection.query("MATCH (p:Person {id: $personId}), (t:Task {id: $taskId}) CREATE (p)-[:OWNS]->(t)", { personId: assignedPersonId, taskId: id });
  });
  return entityToJson(queryOne(graph, "MATCH (t:Task {id: $id}) RETURN t", { id }).t);
}

export function updateTask(graph, { taskId, title, dueAt, status, reason, actorName }) {
  const row = queryOne(graph, "MATCH (t:Task {id: $id}) RETURN t", { id: taskId });
  if (!row) throw Object.assign(new Error("Task not found in this workspace."), { status: 404 });
  const task = props(row.t);
  if (task.status === "cancelled") throw Object.assign(new Error("Cancelled tasks can no longer be edited."), { status: 409 });
  const cleanTitle = title === undefined ? task.title : requiredText(title, "Task title", 3, 120);
  const cleanDueAt = dueAt === undefined ? task.dueAt : validDueDate(dueAt);
  const cleanStatus = status === undefined ? task.status : status;
  if (!TASK_STATUSES.has(cleanStatus)) throw Object.assign(new Error("Choose a valid task status."), { status: 400 });
  const now = new Date().toISOString();
  const cleanReason = String(reason ?? "").trim().slice(0, 500);
  transact(graph, (connection) => {
    connection.query("MATCH (t:Task {id: $id}) SET t.title = $title, t.dueAt = $dueAt, t.status = $status, t.updatedAt = $now", {
      id: taskId, title: cleanTitle, dueAt: cleanDueAt, status: cleanStatus, now
    });
    if (cleanReason.length >= 3) {
      const artifactId = `artifact-${randomUUID()}`;
      connection.query("CREATE (a:Artifact {id: $artifactId, title: $title, kind: 'Task update rationale', date: $date, quote: $quote, author: $author, certainty: 'confirmed'})", {
        artifactId, title: `Update note for ${cleanTitle}`, date: now.slice(0, 10), quote: cleanReason,
        author: String(actorName ?? "Workspace member")
      });
      connection.query("MATCH (a:Artifact {id: $artifactId}), (t:Task {id: $taskId}) CREATE (a)-[:EVIDENCES {certainty: 'confirmed'}]->(t)", { artifactId, taskId });
    }
  });
  return entityToJson(queryOne(graph, "MATCH (t:Task {id: $id}) RETURN t", { id: taskId }).t);
}

function duplicateIncomingEdges(connection, oldId, newId) {
  for (const type of ["DEPENDS_ON", "ASSUMES"]) {
    connection.query(`
MATCH (dependent)-[r:${type}]->(old:Decision {id: $oldId}), (next:Decision {id: $newId})
CREATE (dependent)-[copy:${type}]->(next)
SET copy = properties(r)
RETURN count(copy) AS copied
`, { oldId, newId });
  }
}

function recordRippleReviews(graph, ripple, previousValue, now) {
  const evidence = new Map(ripple.evidence.map((artifact) => [artifact.id, artifact.properties]));
  const notified = new Set();
  for (const impact of ripple.impacts.filter((item) => item.labels.includes("Task"))) {
    for (const { person } of queryRows(graph, CYPHER.owners, { workId: impact.id })) {
      const owner = props(person);
      const key = `${owner.id}:${impact.id}`;
      if (!owner.userId || notified.has(key)) continue;
      notified.add(key);
      const { id: decisionId, properties: decision } = ripple.decision;
      const nodes = impact.path.filter((item) => item.kind === "node");
      let edgeIndex = 0;
      const sources = [];
      const reviewPath = impact.path.map((item) => {
        if (item.kind === "node") return { kind: "node", id: item.id, title: item.title, labels: item.labels };
        // runRipple starts at the changed decision and walks incoming edges, so
        // the next node depends on the previous one in the stored graph.
        const sourceId = nodes[edgeIndex + 1].id;
        const targetId = nodes[edgeIndex++].id;
        const evidenceId = item.properties?.evidenceId ?? null;
        const artifact = evidence.get(evidenceId);
        const certainty = ["confirmed", "inferred"].includes(item.properties?.certainty) ? item.properties.certainty : "unknown";
        sources.push({
          relationship: item.type, sourceId, targetId, certainty, evidenceId,
          title: artifact?.title ?? null, quote: artifact?.quote ?? artifact?.excerpt ?? null
        });
        return { kind: "relationship", type: item.type, sourceId, targetId, properties: { certainty, evidenceId } };
      });
      const proof = {
        recordedAt: now,
        decision: { id: decisionId, version: decision.version, title: decision.title, previousValue, value: decision.value },
        task: { id: impact.id, title: impact.title, owner: owner.name, dueAt: impact.properties.dueAt, status: impact.properties.status },
        impactState: impact.impactState, certainty: impact.certainty, path: reviewPath, sources
      };
      graph.connection.query(
        "MATCH (p:Person {id: $personId}), (d:Decision {id: $decisionId}) CREATE (n:Notification {id: $id, userId: $userId, kind: 'decision_ripple', status: 'pending', title: 'A decision may affect your work', body: $body, createdAt: $now, workId: $workId, decisionId: $decisionId, decisionVersion: $decisionVersion, previousValue: $previousValue, proposedValue: $proposedValue, reviewProofJson: $proof}), (p)-[:RECEIVES]->(n), (n)-[:ABOUT]->(d)",
        { personId: owner.id, userId: owner.userId, id: `notification-${randomUUID()}`, workId: impact.id, decisionId,
          body: `“${impact.title}” is connected to the updated decision. Review the saved dependency path.`,
          now, decisionVersion: decision.version, previousValue, proposedValue: ripple.proposedValue, proof: JSON.stringify(proof) }
      );
    }
  }
}

export function changeDecision(graph, { decisionId, value, reason, actorName, actorUserId, personId }) {
  const oldRow = queryOne(graph, CYPHER.decisionById, { decisionId });
  if (!oldRow) throw Object.assign(new Error("Decision not found"), { status: 404 });
  const old = props(oldRow.d);
  if (old.current !== true) throw Object.assign(new Error("This decision version has been superseded. Preview the current decision instead."), { status: 409 });
  const nextValue = String(value ?? "").trim();
  if (nextValue.length < 3 || nextValue.length > 240) throw Object.assign(new Error("Enter a decision of 3–240 characters."), { status: 400 });
  if (nextValue === old.value) throw Object.assign(new Error("The new decision matches the current one."), { status: 400 });
  const newId = `decision-${randomUUID()}`;
  const artifactId = `artifact-${randomUUID()}`;
  const now = new Date().toISOString();
  const newVersion = Number(old.version ?? 1) + 1;
  const approver = (personId && queryOne(graph, "MATCH (p:Person {id: $id}) RETURN p", { id: personId }))
    ?? (actorUserId && queryOne(graph, "MATCH (p:Person {userId: $id}) RETURN p", { id: actorUserId }));
  const approverId = props(approver?.p).id ?? null;
  return transact(graph, (connection) => {
    connection.query(
      "CREATE (a:Artifact {id: $artifactId, title: 'Decision change rationale', kind: 'Decision record', date: $date, quote: $reason, author: $actorName, certainty: 'confirmed'}), (n:Decision {id: $newId, chainId: $chainId, title: $title, topicKey: $topicKey, value: $value, current: true, version: $version, status: 'approved', updatedAt: $date, proposedBy: $actorName, actorUserId: $actorUserId, reason: $reason, quote: $reason, approvedAt: $date, approvedBy: $actorName, approvedByUserId: $actorUserId}), (a)-[:EVIDENCES {certainty: 'confirmed'}]->(n)",
      { artifactId, date: now, reason: String(reason ?? "").trim().slice(0, 500), actorName, actorUserId: actorUserId ?? null, newId, chainId: old.chainId, title: old.title, topicKey: old.topicKey, value: nextValue, version: newVersion }
    );
    connection.query("MATCH (old:Decision {id: $oldId}), (next:Decision {id: $newId}) SET old.current = false, old.status = 'superseded' CREATE (old)-[:SUPERSEDED_BY {changedAt: $date, reason: $reason}]->(next)", { oldId: decisionId, newId, date: now, reason: String(reason ?? "").trim().slice(0, 500) });
    if (approverId) connection.query("MATCH (p:Person {id: $personId}), (d:Decision {id: $decisionId}) CREATE (p)-[:APPROVED {approvedAt: $now, certainty: 'confirmed'}]->(d)", { personId: approverId, decisionId: newId, now });
    duplicateIncomingEdges(connection, decisionId, newId);
    const ripple = runRipple(graph, newId, nextValue);
    recordRippleReviews(graph, ripple, old.value, now);
    return ripple;
  });
}

function stableConflictId(kind, records, discriminator) {
  const orderedRecords = records.map(({ id, value }) => ({ id, value })).sort((left, right) => left.id.localeCompare(right.id));
  const signature = JSON.stringify({ records: orderedRecords, discriminator });
  const digest = createHash("sha256").update(signature).digest("hex").slice(0, 20);
  return `conflict-${kind}-${digest}`;
}

export function scanContradictions(graph) {
  const found = [];
  const candidateIds = new Set();
  const persistCandidate = ({ id, title, topicKey, evidenceA, evidenceB, recordA, recordB, rule, evidenceIdA = null, evidenceIdB = null }) => {
    const a = props(recordA); const b = props(recordB);
    candidateIds.add(id);
    const previous = queryOne(graph, "MATCH (c:Contradiction {id: $id}) RETURN c", { id });
    const previousStatus = props(previous?.c).status;
    const recordAType = recordA.labels?.[0] ?? "Record";
    const recordBType = recordB.labels?.[0] ?? "Record";
    const decisionA = recordAType === "Decision" ? a.id : null;
    const decisionB = recordBType === "Decision" ? b.id : null;
    transact(graph, (connection) => {
      connection.query("MERGE (c:Contradiction {id: $id}) SET c.title = $title, c.topicKey = $topicKey, c.severity = 'high', c.status = coalesce(c.status, 'open'), c.certainty = 'inferred', c.evidenceA = $evidenceA, c.evidenceB = $evidenceB, c.evidenceIdA = $evidenceIdA, c.evidenceIdB = $evidenceIdB, c.recordAId = $recordAId, c.recordBId = $recordBId, c.recordAType = $recordAType, c.recordBType = $recordBType, c.decisionA = $decisionA, c.decisionB = $decisionB, c.createdAt = coalesce(c.createdAt, $now), c.rule = $rule", {
        id, title, topicKey, evidenceA: evidenceA ?? null, evidenceB: evidenceB ?? null,
        evidenceIdA, evidenceIdB, recordAId: a.id, recordBId: b.id, recordAType, recordBType,
        decisionA, decisionB, now: new Date().toISOString(), rule
      });
      connection.query("MATCH (c:Contradiction {id: $id}), (a {id: $recordAId}), (b {id: $recordBId}) MERGE (c)-[:DETECTED_BETWEEN]->(a) MERGE (c)-[:DETECTED_BETWEEN]->(b)", { id, recordAId: a.id, recordBId: b.id });
    });
    if (previousStatus === "cleared") {
      transact(graph, (connection) => connection.query("MATCH (c:Contradiction {id: $id}) SET c.status = 'open', c.reopenedAt = $now", { id, now: new Date().toISOString() }));
    }
    const asSummary = (record) => ({ id: props(record).id, type: record.labels?.[0] ?? "Record", title: props(record).title, value: props(record).value ?? null, dueAt: props(record).dueAt ?? null, status: props(record).status ?? null, owner: props(record).owner ?? null });
    found.push({
      id, title, topicKey, severity: "high", status: "open", certainty: "inferred",
      evidenceA: evidenceA ?? null, evidenceB: evidenceB ?? null,
      evidenceIdA, evidenceIdB, recordAId: a.id, recordBId: b.id,
      recordAType, recordBType, records: [asSummary(recordA), asSummary(recordB)],
      decisions: decisionA && decisionB ? [asSummary(recordA), asSummary(recordB)] : undefined,
      rule
    });
  };

  for (const pair of queryRows(graph, CYPHER.conflictPairs)) {
    const a = props(pair.a); const b = props(pair.b);
    const key = a.topicKey ?? "untitled";
    const id = stableConflictId("decision", [{ id: a.id, value: a.value }, { id: b.id, value: b.value }], key);
    persistCandidate({
      id, title: `Two active positions on ${key.replaceAll("-", " ")}`, topicKey: key,
      evidenceA: a.quote ?? null, evidenceB: b.quote ?? null,
      recordA: pair.a, recordB: pair.b, rule: "same_topic_different_active_value"
    });
  }

  for (const pair of queryRows(graph, CYPHER.taskDeadlinePairs)) {
    const a = props(pair.a); const b = props(pair.b);
    const key = a.commitmentKey ?? "commitment";
    const id = stableConflictId("deadline", [{ id: a.id, value: a.dueAt }, { id: b.id, value: b.dueAt }], key);
    persistCandidate({
      id, title: `Different deadlines for ${key.replaceAll("-", " ")}`, topicKey: key,
      evidenceA: props(pair.ea).quote ?? null, evidenceB: props(pair.eb).quote ?? null,
      evidenceIdA: props(pair.ea).id ?? null, evidenceIdB: props(pair.eb).id ?? null,
      recordA: pair.a, recordB: pair.b, rule: "same_commitment_different_due_date"
    });
  }
  const generatedRules = new Set(["same_topic_different_active_value", "same_commitment_different_due_date"]);
  const stale = queryRows(graph, "MATCH (c:Contradiction) RETURN c")
    .map((row) => props(row.c))
    .filter((item) => item.status === "open" && generatedRules.has(item.rule) && !candidateIds.has(item.id));
  for (const item of stale) {
    transact(graph, (connection) => connection.query("MATCH (c:Contradiction {id: $id}) SET c.status = 'cleared', c.clearedAt = $now, c.clearReason = 'The current records no longer meet the contradiction rule.'", { id: item.id, now: new Date().toISOString() }));
  }
  const all = queryRows(graph, CYPHER.contradictionList).map((row) => entityToJson(row.c));
  return { detected: candidateIds.size, contradictions: all };
}

export function resolveContradiction(graph, { contradictionId, winningRecordId, winningDecisionId, note, actorUserId }) {
  const row = queryOne(graph, "MATCH (c:Contradiction {id: $id})-[:DETECTED_BETWEEN]->(record) RETURN c, collect(record) AS records", { id: contradictionId });
  if (!row) throw Object.assign(new Error("Contradiction not found"), { status: 404 });
  const contradiction = props(row.c);
  const records = row.records ?? [];
  const winnerId = winningRecordId ?? winningDecisionId;
  const winner = records.find((record) => props(record).id === winnerId);
  if (!winner) throw Object.assign(new Error("Choose one of the linked records."), { status: 400 });
  const winnerType = winner.labels?.[0] ?? "Record";
  const losingRecords = records.filter((record) => props(record).id !== winnerId);
  const cleanNote = String(note ?? "Resolved by keeping the selected position.").trim().slice(0, 500);
  const now = new Date().toISOString();
  transact(graph, (connection) => {
    for (const loser of losingRecords) {
      const loserId = props(loser).id;
      if (loser.labels?.includes("Decision") && winnerType === "Decision") {
        connection.query("MATCH (loser:Decision {id: $loserId}), (winner:Decision {id: $winnerId}) SET loser.current = false, loser.status = 'superseded' MERGE (loser)-[:SUPERSEDED_BY {changedAt: $now, reason: $note}]->(winner)", { loserId, winnerId, now, note: cleanNote });
      } else if (loser.labels?.includes("Task") && winnerType === "Task") {
        connection.query("MATCH (loser:Task {id: $loserId}) SET loser.status = 'cancelled', loser.cancelledAt = $now, loser.cancelledBy = $actorUserId, loser.cancellationReason = $note", { loserId, now, actorUserId, note: cleanNote });
      } else {
        throw Object.assign(new Error("This conflict links records that cannot be resolved together."), { status: 409 });
      }
    }
    connection.query("MATCH (c:Contradiction {id: $id}) SET c.status = 'resolved', c.resolution = $note, c.winningRecordId = $winnerId, c.winningRecordType = $winnerType, c.winningDecisionId = $winnerDecisionId, c.resolvedAt = $now, c.resolvedBy = $actorUserId", { id: contradictionId, note: cleanNote, winnerId, winnerType, winnerDecisionId: winnerType === "Decision" ? winnerId : null, now, actorUserId });
    const notifiedUsers = new Set();
    for (const record of records) {
      const recordId = props(record).id;
      const owners = record.labels?.includes("Task")
        ? queryRows(graph, "MATCH (person:Person)-[:OWNS]->(work:Task {id: $recordId}) RETURN DISTINCT person", { recordId })
        : queryRows(graph, "MATCH (person:Person)-[:PROPOSED|APPROVED]->(work:Decision {id: $recordId}) RETURN DISTINCT person", { recordId });
      for (const ownerRow of owners) {
        const person = props(ownerRow.person);
        if (!person.userId || notifiedUsers.has(person.userId)) continue;
        notifiedUsers.add(person.userId);
        const taskConflict = winnerType === "Task";
        connection.query("MATCH (p:Person {id: $personId}), (c:Contradiction {id: $contradictionId}) CREATE (n:Notification {id: $id, userId: $userId, kind: 'resolution', status: 'pending', title: $title, body: $body, createdAt: $now, recordId: $recordId}), (p)-[:RECEIVES]->(n), (n)-[:ABOUT]->(c)", {
          id: `notification-${randomUUID()}`, userId: person.userId, personId: person.id,
          title: taskConflict ? "Deadline conflict resolved" : "Decision conflict resolved",
          body: taskConflict ? `A task deadline conflict was resolved: ${contradiction.title}.` : `A decision conflict was resolved: ${contradiction.title}.`,
          now, recordId, contradictionId
        });
      }
    }
  });
  return { id: contradictionId, status: "resolved", resolvedBy: actorUserId, winningRecordId: winnerId, winningRecordType: winnerType };
}

function savedReviewProof(notification, decision) {
  const notice = props(notification);
  const revision = props(decision);
  if (notice.kind !== "decision_ripple" || !notice.reviewProofJson ||
      notice.decisionId !== revision.id || notice.decisionVersion !== revision.version) return null;
  try {
    const proof = JSON.parse(notice.reviewProofJson);
    return proof?.decision?.id === revision.id && proof.decision.version === revision.version &&
      proof.task?.id === notice.workId && Array.isArray(proof.path) && Array.isArray(proof.sources) ? proof : null;
  } catch { return null; }
}

// Workspace-visible progress, not the recipient's evidence or acknowledgement token.
export function getDecisionReviewProgress(graph, history) {
  const progress = new Map(history.map((revision) => [revision.id, {
    decisionId: revision.id, version: revision.properties.version, current: revision.properties.current === true,
    acknowledged: 0, pending: 0, historical: 0, legacy: 0, reviews: []
  }]));
  if (!progress.size) return [];
  const rows = queryRows(graph, `
    MATCH (person:Person)-[:RECEIVES]->(n:Notification {kind:'decision_ripple'})-[:ABOUT]->(d:Decision)
    WHERE d.id IN $decisionIds AND n.userId = person.userId
    OPTIONAL MATCH (person)-[:ACKNOWLEDGED]->(a:Acknowledgement)-[:ABOUT]->(n)
    RETURN person, n, d, a ORDER BY n.createdAt, n.workId, person.name
  `, { decisionIds: [...progress.keys()] });
  const seen = new Set();
  for (const { person, n, d, a } of rows) {
    const note = props(n), decision = props(d), owner = props(person), receipt = props(a);
    if (seen.has(note.id)) continue;
    seen.add(note.id);
    const revision = progress.get(decision.id);
    const proof = savedReviewProof(n, d);
    const acknowledged = Boolean(proof && receipt.id && receipt.userId === note.userId &&
      receipt.decisionId === decision.id && receipt.decisionVersion === decision.version &&
      note.status === "acknowledged");
    const status = !proof ? "legacy" : acknowledged ? "acknowledged" : !revision.current ? "historical" : "pending";
    revision[status]++;
    revision.reviews.push({
      owner: proof?.task?.owner || owner.name || "Unrecorded owner",
      task: proof?.task?.title || "Earlier review",
      status, acknowledgedAt: acknowledged ? receipt.createdAt ?? null : null
    });
  }
  return [...progress.values()];
}

function notificationSummary(notification, decision, proof = savedReviewProof(notification, decision)) {
  const item = entityToJson(notification);
  const { reviewProofJson, ...properties } = item.properties;
  if (properties.kind !== "decision_ripple") return { ...item, properties };
  const reviewState = !proof ? "legacy" : props(decision).current === true ? "current" : "superseded";
  // Historical acknowledgements remain facts about the old version; they
  // never count as acknowledgement of the replacement.
  if (properties.status === "pending" && reviewState !== "current") properties.status = "historical";
  return { ...item, properties, reviewState };
}

function notificationFor(graph, { notificationId, userId, personId }) {
  const notification = queryOne(graph,
    "MATCH (p:Person {id: $personId, userId: $userId})-[:RECEIVES]->(n:Notification {id: $id, userId: $userId}) OPTIONAL MATCH (n)-[:ABOUT]->(d:Decision) RETURN n, d",
    { id: notificationId, userId, personId }
  );
  if (!notification) throw Object.assign(new Error("Notification not found for this account"), { status: 404 });
  return notification;
}

function findAcknowledgement(graph, notificationId, personId) {
  return queryOne(graph,
    "MATCH (p:Person {id: $personId})-[:ACKNOWLEDGED]->(a:Acknowledgement)-[:ABOUT]->(n:Notification {id: $id}) RETURN a",
    { personId, id: notificationId }
  )?.a;
}

export function getNotificationReview(graph, identity) {
  const { n, d } = notificationFor(graph, identity);
  const proof = savedReviewProof(n, d);
  const notification = notificationSummary(n, d, proof);
  if (notification.properties.kind !== "decision_ripple") throw Object.assign(new Error("This notification is not a decision review."), { status: 404 });
  const receipt = findAcknowledgement(graph, identity.notificationId, identity.personId);
  return {
    notification, proof, acknowledgement: receipt ? entityToJson(receipt) : null,
    canAcknowledge: notification.reviewState === "current" && notification.properties.status === "pending"
  };
}

export function acknowledgeNotification(graph, { notificationId, userId, personId, expectedDecisionId, expectedVersion }) {
  const notification = notificationFor(graph, { notificationId, userId, personId });
  const notice = props(notification.n);
  const isDecisionReview = notice.kind === "decision_ripple";
  if (isDecisionReview) {
    const summary = notificationSummary(notification.n, notification.d);
    if (summary.reviewState !== "current") throw Object.assign(new Error("This notice is historical and cannot acknowledge the current decision. Open the latest review from your inbox."), { status: 409 });
    if (expectedDecisionId !== notice.decisionId || expectedVersion !== notice.decisionVersion) {
      throw Object.assign(new Error("Open this notice and review its exact decision version before acknowledging."), { status: 409 });
    }
  }
  const existing = findAcknowledgement(graph, notificationId, personId);
  const revision = isDecisionReview ? { decisionId: notice.decisionId, decisionVersion: notice.decisionVersion } : {};
  if (notice.status === "acknowledged" || existing) {
    return {
      id: notificationId,
      status: "acknowledged",
      acknowledgedAt: notice.acknowledgedAt ?? props(existing).createdAt ?? null,
      acknowledgementId: props(existing).id ?? null,
      alreadyAcknowledged: true,
      ...revision
    };
  }
  const now = new Date().toISOString();
  const acknowledgementId = `ack-${randomUUID()}`;
  transact(graph, (connection) => {
    connection.query("MATCH (p:Person {id: $personId}), (n:Notification {id: $id}) SET n.status = 'acknowledged', n.acknowledgedAt = $now CREATE (a:Acknowledgement {id: $ackId, userId: $userId, createdAt: $now}), (p)-[:ACKNOWLEDGED]->(a), (a)-[:ABOUT]->(n)", { id: notificationId, now, userId, personId, ackId: acknowledgementId });
    if (isDecisionReview) {
      connection.query("MATCH (a:Acknowledgement {id: $ackId}), (d:Decision {id: $decisionId}) SET a.decisionId = $decisionId, a.decisionVersion = $decisionVersion CREATE (a)-[:ABOUT]->(d)", { ackId: acknowledgementId, ...revision });
    }
  });
  return { id: notificationId, status: "acknowledged", acknowledgedAt: now, acknowledgementId, alreadyAcknowledged: false, ...revision };
}

export function createScenario(graph, { decisionId, value, name, reason, actorUserId, actorName }) {
  const baseRow = queryOne(graph, CYPHER.decisionById, { decisionId });
  if (!baseRow) throw Object.assign(new Error("Decision not found"), { status: 404 });
  const base = props(baseRow.d);
  const scenarioId = `scenario-${randomUUID()}`;
  const branchDecisionId = `branch-${randomUUID()}`;
  const now = new Date().toISOString();
  transact(graph, (connection) => {
    connection.query("CREATE (s:Scenario {id: $scenarioId, name: $name, reason: $reason, ownerUserId: $actorUserId, createdAt: $now, baseDecisionId: $decisionId, baselineValue: $baselineValue, candidateValue: $candidateValue}), (d:Decision {id: $branchId, chainId: $chainId, title: $title, topicKey: $topicKey, value: $candidateValue, current: false, version: $version, status: 'simulation', updatedAt: $now, proposedBy: $actorName, scenarioId: $scenarioId}), (s)-[:OVERRIDES]->(d)", {
      scenarioId, name: String(name || `What if ${value}`).slice(0, 100), reason: String(reason ?? "").slice(0, 500), actorUserId, now, decisionId, baselineValue: base.value, candidateValue: String(value).trim(), branchId: branchDecisionId, chainId: `${base.chainId}:${scenarioId}`, title: base.title, topicKey: base.topicKey, version: base.version, actorName
    });
    connection.query("MATCH (s:Scenario {id: $scenarioId}), (base:Decision {id: $decisionId}) CREATE (s)-[:BRANCHED_FROM]->(base)", { scenarioId, decisionId });
    duplicateIncomingEdges(connection, decisionId, branchDecisionId);
  });
  const baseline = runRipple(graph, decisionId, base.value);
  const alternative = runRipple(graph, branchDecisionId, String(value).trim());
  const scenario = entityToJson(queryOne(graph, CYPHER.scenarioList)?.s);
  return {
    id: scenarioId,
    name: String(name || `What if ${value}`).slice(0, 100),
    baseDecision: baseline.decision,
    branchDecisionId,
    baseline,
    alternative,
    delta: {
      baselineRework: baseline.reworkCount,
      alternativeRework: alternative.reworkCount,
      newlyAtRisk: alternative.impacts.filter((impact) => impact.impactState === "rework" && !baseline.impacts.some((prior) => prior.id === impact.id && prior.impactState === "rework")).length,
      totalChange: alternative.totalCount - baseline.totalCount
    },
    createdAt: now
  };
}

function normalizedPhrase(value) {
  return String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function abstainedAnswer(reason, query = "") {
  const suggestedQuestions = [
    "Are there any active conflicts in this workspace?",
    "Who owns [exact task title]?",
    "What work depends on [exact decision title]?"
  ];
  return {
    status: "abstained",
    abstained: true,
    answer: reason,
    reason,
    suggestedQuestions,
    supportedActions: ["conflict_check", "task_owner_lookup", "decision_ripple"],
    decision: null,
    proposedValue: null,
    facts: [],
    impacts: [],
    evidence: [],
    query,
    mode: "graph-rule"
  };
}

export function askGraph(graph, question) {
  const normalized = String(question ?? "").trim();
  if (normalized.length < 6) throw Object.assign(new Error("Ask a project question in a full sentence."), { status: 400 });
  const questionPhrase = normalizedPhrase(normalized);

  // Route workspace-wide conflict analysis only when the question explicitly asks
  // about a conflict or describes deadlines as mismatched.
  const conflicts = /\b(conflict|conflicting|contradict|contradiction|disagree|disagreement)\b/i.test(normalized)
    || /\b(?:different|mismatched|inconsistent)\s+(?:task\s+)?deadlines?\b/i.test(normalized)
    || /\bdeadlines?\s+(?:conflict|conflicting|disagree|differ)\b/i.test(normalized);
  if (conflicts) {
    const scan = scanContradictions(graph);
    const open = scan.contradictions.filter((item) => item.properties?.status === "open");
    const taskDeadlineCount = open.filter((item) => item.properties?.rule === "same_commitment_different_due_date").length;
    const decisionCount = open.filter((item) => item.properties?.rule === "same_topic_different_active_value").length;
    const descriptions = [];
    if (decisionCount) descriptions.push(`${decisionCount} decision pair${decisionCount === 1 ? "" : "s"} share a topic but record different active values`);
    if (taskDeadlineCount) descriptions.push(`${taskDeadlineCount} task pair${taskDeadlineCount === 1 ? "" : "s"} share a commitment but have different due dates`);
    const evidence = open.map((item) => ({
      title: item.properties.title,
      quoteA: item.properties.evidenceA ?? null,
      quoteB: item.properties.evidenceB ?? null,
      evidenceIdA: item.properties.evidenceIdA ?? null,
      evidenceIdB: item.properties.evidenceIdB ?? null,
      recordAId: item.properties.recordAId,
      recordBId: item.properties.recordBId,
      recordAType: item.properties.recordAType,
      recordBType: item.properties.recordBType,
      rule: item.properties.rule,
      certainty: "inferred",
      id: item.id
    }));
    return {
      status: "answered",
      abstained: false,
      answer: open.length ? `I found ${open.length} active structured conflict${open.length === 1 ? "" : "s"}: ${descriptions.join("; ")}. Each result identifies its records and shows stored evidence when available.` : "I found no active conflicts under the structured checks: same-topic active decisions with different values, and same-commitment active tasks with different due dates and stored evidence.",
      evidence,
      facts: [],
      query: `${CYPHER.conflictPairs}\n${CYPHER.taskDeadlinePairs}`,
      mode: "graph-rule"
    };
  }

  const ownerIntent = /^(?:who\s+owns|who\s+is\s+responsible\s+for|who\s+is\s+(?:the\s+)?owner\s+of)\s+(.+?)[?.!]*$/i.exec(normalized);
  if (ownerIntent) {
    const requestedTask = normalizedPhrase(ownerIntent[1]).replace(/^(?:the)\s+/, "");
    const taskRows = queryRows(graph, "MATCH (t:Task) RETURN t");
    const tasks = taskRows.map((row) => row.t).filter((task) => normalizedPhrase(props(task).title) === requestedTask);
    if (tasks.length !== 1) {
      return abstainedAnswer(tasks.length ? "I found more than one task with that exact title. Include a more specific task title so I can identify its owner." : "I couldn't match that wording to an exact task title in this workspace. Try the task's full title as shown in the project.", "MATCH (t:Task) RETURN t");
    }
    const task = tasks[0];
    const taskProperties = props(task);
    const owners = queryRows(graph, CYPHER.owners, { workId: taskProperties.id }).map((row) => row.person);
    if (!owners.length) return abstainedAnswer(`I found “${taskProperties.title}”, but there is no OWNS relationship recorded for it.`, CYPHER.owners);
    const facts = owners.map((person) => ({
      taskId: taskProperties.id,
      taskTitle: taskProperties.title,
      ownerPersonId: props(person).id,
      ownerName: props(person).name ?? props(person).title ?? "Unnamed person",
      relationship: "OWNS",
      certainty: "confirmed"
    }));
    const ownerNames = facts.map((fact) => fact.ownerName).join(", ");
    return {
      status: "answered",
      abstained: false,
      answer: `${ownerNames} ${facts.length === 1 ? "owns" : "own"} “${taskProperties.title}” according to the recorded OWNS relationship${facts.length === 1 ? "" : "s"}.`,
      decision: null,
      proposedValue: null,
      facts,
      impacts: [],
      evidence: [],
      query: CYPHER.owners,
      mode: "graph-rule"
    };
  }

  const changeIntent = /\b(?:switch|change|move)\b/i.test(normalized);
  const rippleIntent = changeIntent || /\b(?:downstream|impact|impacts|affected|affect|depends on|depend on|implication|implications|ripple)\b/i.test(normalized);
  if (!rippleIntent) return abstainedAnswer("I can answer conflict checks, exact task-owner lookups, and decision ripple questions. Include the full task or decision title and ask what depends on it or what would change.");

  const decisions = queryRows(graph, CYPHER.currentDecisions).map((row) => row.d);
  const candidates = decisions.map((decision) => ({ decision, properties: props(decision) }));
  const matched = candidates.filter(({ properties }) => {
    const title = normalizedPhrase(properties.title);
    const topic = normalizedPhrase(String(properties.topicKey ?? "").replaceAll("-", " "));
    return (title.length > 0 && questionPhrase.includes(title)) || (topic.length > 0 && questionPhrase.includes(topic));
  });
  if (matched.length !== 1) {
    const reason = matched.length > 1
      ? "This question mentions more than one current decision. Ask about one decision by its full title at a time."
      : "I couldn't match the question to a current decision by its title or topic. Include the decision's full title as shown in this workspace.";
    return abstainedAnswer(reason, CYPHER.currentDecisions);
  }
  if (changeIntent && !/\bto\s+[^?.!]+/i.test(normalized)) {
    return abstainedAnswer("I found the decision, but couldn't identify a proposed replacement value. State what it would change to.", CYPHER.currentDecisions);
  }
  const selected = matched[0];
  const proposed = changeIntent ? /\b(?:switch|change|move)\b[\s\S]*?\bto\s+(.+?)(?:[?.!]|$)/i.exec(normalized)?.[1]?.trim() : undefined;
  if (changeIntent && !proposed) return abstainedAnswer("I found the decision, but couldn't identify a proposed replacement value. State what it would change to.", CYPHER.currentDecisions);
  const ripple = runRipple(graph, selected.properties.id, proposed ?? selected.properties.value);
  const impactSentence = ripple.impacts.slice(0, 4).map((item) => `${item.title} (${item.hops} hop${item.hops === 1 ? "" : "s"})`).join("; ");
  const answer = ripple.totalCount
    ? proposed
      ? `If “${selected.properties.title}” changes from “${selected.properties.value}” to “${proposed}”, graph traversal reaches ${ripple.totalCount} connected work item${ripple.totalCount === 1 ? "" : "s"} across ${ripple.hiddenCount ? "multiple hops" : "direct links"}. ${impactSentence}${ripple.hiddenCount ? `, plus ${ripple.hiddenCount} indirect item${ripple.hiddenCount === 1 ? "" : "s"}.` : "."}`
      : `At its current value “${selected.properties.value}”, “${selected.properties.title}” connects to ${ripple.totalCount} downstream work item${ripple.totalCount === 1 ? "" : "s"}. ${impactSentence}${ripple.hiddenCount ? `, plus ${ripple.hiddenCount} indirect item${ripple.hiddenCount === 1 ? "" : "s"}.` : "."}`
    : `I found no downstream dependencies connected to “${selected.properties.title}” in the current graph.`;
  return {
    status: "answered",
    abstained: false,
    answer,
    decision: selected.properties,
    proposedValue: proposed ?? selected.properties.value,
    facts: [],
    impacts: ripple.impacts,
    evidence: ripple.evidence,
    query: CYPHER.ripple,
    elapsedMs: ripple.elapsedMs,
    mode: "graph-rule"
  };
}

export function exportGraphPack(graph) {
  const nodes = queryRows(graph, CYPHER.exportNodes).map((row) => ({ labels: row.labels, properties: entityToJson(row.properties) }));
  const relationships = queryRows(graph, CYPHER.exportEdges).map((row) => ({ sourceId: row.sourceId, type: row.type, properties: entityToJson(row.properties), targetId: row.targetId }));
  return { format: "samepage-nexus-graph-pack", version: 1, exportedAt: new Date().toISOString(), nodes, relationships };
}

export function importGraphPack(graph, pack) {
  if (pack?.format !== "samepage-nexus-graph-pack" || pack.version !== 1 || !Array.isArray(pack.nodes) || !Array.isArray(pack.relationships)) throw Object.assign(new Error("This file is not a supported Nexus Graph Pack."), { status: 400 });
  const allowedLabels = new Set(["Person", "Decision", "Assumption", "Task", "Artifact", "Contradiction", "Notification", "Acknowledgement", "Scenario", "Project"]);
  const allowedRels = new Set(["PROPOSED", "APPROVED", "OWNS", "SUPERSEDED_BY", "DEPENDS_ON", "ASSUMES", "CONFLICTS_WITH", "DETECTED_BETWEEN", "EVIDENCES", "SUPPORTS", "BELONGS_TO", "RECEIVES", "ABOUT", "ACKNOWLEDGED", "BRANCHED_FROM", "OVERRIDES"]);
  if (pack.nodes.length > 2000 || pack.relationships.length > 6000) throw Object.assign(new Error("Graph pack exceeds the safe import limit."), { status: 413 });
  for (const node of pack.nodes) if (!Array.isArray(node.labels) || node.labels.length !== 1 || !allowedLabels.has(node.labels[0]) || !node.properties || typeof node.properties !== "object") throw Object.assign(new Error("Graph pack contains an unsupported node."), { status: 400 });
  for (const edge of pack.relationships) if (!allowedRels.has(edge.type) || !edge.sourceId || !edge.targetId) throw Object.assign(new Error("Graph pack contains an unsupported relationship."), { status: 400 });
  transact(graph, (connection) => {
    for (const node of pack.nodes) {
      const label = node.labels[0];
      connection.query(`CREATE (n:${label} $properties)`, { properties: node.properties });
    }
    for (const edge of pack.relationships) {
      connection.query(`MATCH (a {id: $sourceId}), (b {id: $targetId}) CREATE (a)-[r:${edge.type}]->(b) SET r = $properties`, { sourceId: edge.sourceId, targetId: edge.targetId, properties: edge.properties ?? {} });
    }
  });
  return { importedNodes: pack.nodes.length, importedRelationships: pack.relationships.length };
}
