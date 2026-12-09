import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const expectedVersion = JSON.parse(require("node:fs").readFileSync(new URL("../package.json", import.meta.url), "utf8")).dependencies["@relate/relate"];
let relate;
try {
  relate = require("@relate/relate");
} catch (error) {
  throw new Error(`Relate SDK is not installed. Run npm ci first. ${error.message}`);
}
const installedVersion = require("@relate/relate/package.json").version;
assert.equal(installedVersion, expectedVersion, `Expected @relate/relate ${expectedVersion}`);
assert.equal(typeof relate.Database?.open, "function", "Database.open must be present in the installed SDK");

const tempDir = mkdtempSync(path.join(os.tmpdir(), "samepage-nexus-relate-verify-"));
const storePath = path.join(tempDir, "verify.rl");
const database = relate.Database.open(storePath);
const connection = database.connect();
const rootId = "verify-root-decision";
const middleId = "verify-middle-assumption";
const taskId = "verify-downstream-task";

connection.begin();
connection.query(
  "CREATE (root:Decision {id: $rootId, title: $title}), (middle:Assumption {id: $middleId, title: 'Invite token assumption'}), (task:Task {id: $taskId, title: 'Integration test'}), (middle)-[:ASSUMES {certainty: 'inferred', confidence: 0.8}]->(root), (task)-[:DEPENDS_ON {certainty: 'confirmed'}]->(middle)",
  { rootId, middleId, taskId, title: "Pilot team's sign-in decision" }
);
connection.commit();

const result = connection.query(
  "MATCH p=(root:Decision {id: $rootId})<-[:DEPENDS_ON|ASSUMES*1..3]-(affected) RETURN p",
  { rootId }
);
assert.ok(Array.isArray(result.rows), "Query results should expose rows");
const taskPath = result.rows.map((row) => row.p).find((pathValue) => {
  if (!Array.isArray(pathValue)) return false;
  return pathValue.some((item) => item?.kind === "node" && item.properties?.id === taskId);
});
assert.ok(taskPath, "The reverse, two-hop dependency traversal should reach the task");
assert.equal(taskPath.filter((item) => item?.kind === "relationship").length, 2);
assert.ok(existsSync(storePath), "The SDK should create a persistent store at the supplied path");

console.log(JSON.stringify({
  check: "Relate SDK smoke verification",
  sdk: `@relate/relate ${installedVersion}`,
  persistentPathCreated: true,
  parameterizedCreate: "passed",
  transactionCommit: "passed",
  reverseDirectedMultiHopTraversal: "passed",
  verifiedPathRelationshipCount: taskPath.filter((item) => item?.kind === "relationship").length,
  store: path.relative(path.dirname(fileURLToPath(import.meta.url)), storePath)
}, null, 2));
