import { performance } from "node:perf_hooks";
import { openMemoryGraph, transact, RELATE_VERSION } from "../src/graph/relate.mjs";
import { runRipple, scanContradictions } from "../src/graph/service.mjs";
import { contradictionCases, rippleCases, benchmarkCaseCount } from "./benchmark-cases.mjs";

const graph = openMemoryGraph();
const connection = graph.connection;
const labelsByHop = ["Task", "Assumption", "Decision"];
const dependencyTypes = ["DEPENDS_ON", "ASSUMES"];

function assertEqual(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function createRippleNode(testCase, id, title, label = "Task", current = false) {
  connection.query(
    `CREATE (n:${label} {id: $id, title: $title, topicKey: $topicKey, value: $value, quote: $quote, current: $current})`,
    {
      id,
      title,
      topicKey: `benchmark-ripple:${testCase.topic}`,
      value: testCase.expectedValue,
      quote: `Synthetic evidence for ${title}: ${testCase.expectedValue}.`,
      current
    }
  );
}

function createDependency(testCase, dependentId, prerequisiteId, ordinal, evidencedNodes) {
  const artifactId = `${testCase.id}-evidence`;
  const relationType = dependencyTypes[(ordinal - 1) % dependencyTypes.length];
  const inferred = testCase.inferredEveryEdge || testCase.inferredHop === ordinal;
  connection.query(
    `MATCH (dependent {id: $dependentId}), (prerequisite {id: $prerequisiteId})
     CREATE (dependent)-[:${relationType} {certainty: $certainty, confidence: $confidence, expectedValue: $expectedValue, evidenceId: $artifactId}]->(prerequisite)`,
    {
      dependentId,
      prerequisiteId,
      artifactId,
      certainty: inferred ? "inferred" : "confirmed",
      confidence: inferred ? 0.72 : 1,
      expectedValue: testCase.expectedValue
    }
  );
  if (!evidencedNodes.has(dependentId)) {
    connection.query(
      "MATCH (artifact:Artifact {id: $artifactId}), (dependent {id: $dependentId}) CREATE (artifact)-[:EVIDENCES {certainty: 'confirmed'}]->(dependent)",
      { artifactId, dependentId }
    );
    evidencedNodes.add(dependentId);
  }
}

function createRippleFixtures() {
  transact(graph, () => {
    for (const testCase of rippleCases) {
      const rootId = `${testCase.id}-decision`;
      const artifactId = `${testCase.id}-evidence`;
      const topicKey = `benchmark-ripple:${testCase.topic}`;
      connection.query(
        "CREATE (d:Decision {id: $id, chainId: $id, title: $title, topicKey: $topicKey, value: $value, quote: $quote, current: true, version: 1, status: 'approved', updatedAt: '2026-12-01T00:00:00Z'})",
        { id: rootId, title: testCase.title, topicKey, value: testCase.expectedValue, quote: `Synthetic source: ${testCase.title} is ${testCase.expectedValue}.` }
      );
      connection.query(
        "CREATE (a:Artifact {id: $id, title: $title, kind: 'Benchmark evidence', date: '2026-12-01', quote: $quote, author: 'Synthetic benchmark fixture', certainty: 'confirmed'})",
        { id: artifactId, title: `${testCase.title} evidence`, quote: `Fixture says ${testCase.expectedValue}.` }
      );

      const evidencedNodes = new Set();
      let nodeCounter = 0;
      const addNode = (title, label = "Task") => {
        nodeCounter += 1;
        const id = `${testCase.id}-impact-${nodeCounter}`;
        createRippleNode(testCase, id, title, label);
        return id;
      };

      if (testCase.topology === "chain" || testCase.topology === "chain-bounded") {
        let prerequisiteId = rootId;
        for (let hop = 1; hop <= testCase.depth; hop += 1) {
          const label = labelsByHop[(hop - 1) % labelsByHop.length];
          const dependentId = addNode(`${testCase.title} downstream item ${hop}`, label);
          createDependency(testCase, dependentId, prerequisiteId, hop, evidencedNodes);
          prerequisiteId = dependentId;
        }
      } else if (testCase.topology === "diamond") {
        const left = addNode(`${testCase.title} left branch`, "Task");
        const right = addNode(`${testCase.title} right branch`, "Assumption");
        const shared = addNode(`${testCase.title} shared descendant`, "Task");
        createDependency(testCase, left, rootId, 1, evidencedNodes);
        createDependency(testCase, right, rootId, 1, evidencedNodes);
        createDependency(testCase, shared, left, 2, evidencedNodes);
        createDependency(testCase, shared, right, 2, evidencedNodes);
      } else if (testCase.topology === "branch") {
        const first = addNode(`${testCase.title} first branch`, "Task");
        const second = addNode(`${testCase.title} second branch`, "Assumption");
        const firstChild = addNode(`${testCase.title} first branch child`, "Task");
        const secondChild = addNode(`${testCase.title} second branch child`, "Decision");
        const thirdChild = addNode(`${testCase.title} shared branch child`, "Task");
        createDependency(testCase, first, rootId, 1, evidencedNodes);
        createDependency(testCase, second, rootId, 1, evidencedNodes);
        createDependency(testCase, firstChild, first, 2, evidencedNodes);
        createDependency(testCase, secondChild, first, 2, evidencedNodes);
        createDependency(testCase, thirdChild, second, 2, evidencedNodes);
      } else if (testCase.topology === "cycle-bounded") {
        const cycleNodes = [];
        for (let hop = 1; hop <= 5; hop += 1) {
          cycleNodes.push(addNode(`${testCase.title} cycle item ${hop}`, labelsByHop[(hop - 1) % labelsByHop.length]));
        }
        let prerequisiteId = rootId;
        for (let hop = 1; hop <= cycleNodes.length; hop += 1) {
          createDependency(testCase, cycleNodes[hop - 1], prerequisiteId, hop, evidencedNodes);
          prerequisiteId = cycleNodes[hop - 1];
        }
        // Close the directed ring. The path back to the root is six edges away,
        // outside the application's five-hop traversal bound.
        createDependency(testCase, rootId, prerequisiteId, 6, evidencedNodes);
      } else {
        throw new Error(`Unsupported benchmark topology: ${testCase.topology}`);
      }

      // Stored direction is dependent -> prerequisite. This edge points outward
      // from the changed decision and must not be mistaken for a dependant.
      const decoyId = `${testCase.id}-forward-decoy`;
      connection.query("CREATE (n:Task {id: $id, title: 'Forward-only decoy'})", { id: decoyId });
      connection.query(
        "MATCH (dependent:Decision {id: $sourceId}), (prerequisite:Task {id: $targetId}) CREATE (dependent)-[:DEPENDS_ON {certainty: 'confirmed'}]->(prerequisite)",
        { sourceId: rootId, targetId: decoyId }
      );
    }

    for (const testCase of contradictionCases) {
      const topicKey = `benchmark-conflict:${testCase.topic}`;
      const controlTopicKey = `benchmark-control:${testCase.topic}`;
      const supersededTopicKey = `benchmark-superseded-control:${testCase.topic}`;
      const createDecision = (id, key, value, quote, current, status = "proposed") => connection.query(
        "CREATE (d:Decision {id: $id, chainId: $chainId, title: $title, topicKey: $topicKey, value: $value, quote: $quote, current: $current, status: $status, version: 1, updatedAt: '2026-12-01T00:00:00Z'})",
        { id, chainId: id, title: `Synthetic ${testCase.topic} position`, topicKey: key, value, quote, current, status }
      );

      createDecision(`${testCase.id}-a`, topicKey, "Position A", "Synthetic evidence: Position A is the active commitment.", true);
      createDecision(`${testCase.id}-b`, topicKey, "Position B", "Synthetic evidence: Position B is the active commitment.", true);
      createDecision(`${testCase.id}-control-a`, controlTopicKey, "Same position", "Synthetic evidence: control position.", true);
      createDecision(`${testCase.id}-control-b`, controlTopicKey, "Same position", "Synthetic evidence: control position.", true);
      createDecision(`${testCase.id}-superseded-active`, supersededTopicKey, "Current position", "Synthetic evidence: current position.", true);
      createDecision(`${testCase.id}-superseded-old`, supersededTopicKey, "Old incompatible position", "Synthetic evidence: superseded position.", false, "superseded");
    }
  });
}

function validateRipples() {
  const results = [];
  for (const testCase of rippleCases) {
    const started = performance.now();
    const result = runRipple(graph, `${testCase.id}-decision`, testCase.proposedValue);
    const durationMs = performance.now() - started;
    for (const metric of ["totalCount", "directCount", "hiddenCount", "reworkCount", "inferredCount"]) {
      assertEqual(result[metric], testCase.expected[metric], `${testCase.id}.${metric}`);
    }
    const impactIds = result.impacts.map((impact) => impact.id);
    assertEqual(new Set(impactIds).size, impactIds.length, `${testCase.id}.unique impacts`);
    if (impactIds.includes(`${testCase.id}-decision`)) {
      throw new Error(`${testCase.id}: a cycle returned the changed root as its own impact`);
    }
    if (impactIds.includes(`${testCase.id}-forward-decoy`)) {
      throw new Error(`${testCase.id}: forward-only dependency was incorrectly traversed as a downstream impact`);
    }
    if (result.impacts.some((impact) => impact.hops > 5)) {
      throw new Error(`${testCase.id}: ripple exceeded the five-hop Cypher bound`);
    }
    if (result.impacts.some((impact) => !impact.evidenceIds.includes(`${testCase.id}-evidence`))) {
      throw new Error(`${testCase.id}: an impact path lost its evidence reference`);
    }
    results.push({ id: testCase.id, topology: testCase.topology, hops: testCase.expected.totalCount, durationMs });
  }
  return results;
}

function validateContradictions() {
  const started = performance.now();
  const first = scanContradictions(graph);
  const firstDurationMs = performance.now() - started;
  assertEqual(first.detected, contradictionCases.length, "active contradiction count");
  for (const testCase of contradictionCases) {
    const conflictTopicKey = `benchmark-conflict:${testCase.topic}`;
    const controlTopicKey = `benchmark-control:${testCase.topic}`;
    const supersededTopicKey = `benchmark-superseded-control:${testCase.topic}`;
    const matching = first.contradictions.filter((item) => item.properties?.topicKey === conflictTopicKey);
    const controls = first.contradictions.filter((item) => item.properties?.topicKey === controlTopicKey);
    const supersededControls = first.contradictions.filter((item) => item.properties?.topicKey === supersededTopicKey);
    assertEqual(matching.length, testCase.expectedConflicts, `${testCase.id}.conflicts`);
    assertEqual(controls.length, testCase.expectedControlConflicts, `${testCase.id}.same-value controls`);
    assertEqual(supersededControls.length, 0, `${testCase.id}.superseded controls`);
    if (!matching[0]?.properties?.evidenceA || !matching[0]?.properties?.evidenceB) {
      throw new Error(`${testCase.id}: contradiction omitted supporting synthetic quotes`);
    }
  }
  const second = scanContradictions(graph);
  assertEqual(second.detected, contradictionCases.length, "repeat contradiction count");
  assertEqual(second.contradictions.length, contradictionCases.length, "repeat scan persisted unique conflicts");
  return { cases: contradictionCases.length, durationMs: firstDurationMs, repeatedScanUniqueCount: second.contradictions.length };
}

createRippleFixtures();
const rippleResults = validateRipples();
const contradictionResult = validateContradictions();
assertEqual(rippleResults.length + contradictionResult.cases, benchmarkCaseCount, "benchmark scenario count");

const rippleDurations = rippleResults.map((item) => item.durationMs).sort((a, b) => a - b);
const medianMs = rippleDurations[Math.floor(rippleDurations.length / 2)];
const p95Ms = rippleDurations[Math.ceil(rippleDurations.length * 0.95) - 1];
const topologyCounts = Object.fromEntries([...new Set(rippleCases.map((item) => item.topology))]
  .map((topology) => [topology, rippleCases.filter((item) => item.topology === topology).length]));

console.log(JSON.stringify({
  benchmark: "samepage-nexus-graph-intelligence",
  sdk: `@relate/relate ${RELATE_VERSION}`,
  node: process.version,
  graph: "Relate in-memory graph built from deterministic synthetic fixtures",
  scenarioCount: benchmarkCaseCount,
  passed: benchmarkCaseCount,
  failed: 0,
  ripple: {
    cases: rippleResults.length,
    topologies: topologyCounts,
    medianQueryMs: Number(medianMs.toFixed(3)),
    p95QueryMs: Number(p95Ms.toFixed(3))
  },
  contradictions: contradictionResult,
  checks: ["rework and unchanged values", "confirmed and inferred evidence", "shared-descendant deduplication", "six-node cycle with five-hop bound", "beyond-five-hop truncation", "reverse-direction negative controls", "same-value and superseded contradiction controls"],
  note: "Timings are measurements from this run and vary by machine; no baseline or competitor comparison is implied."
}, null, 2));
