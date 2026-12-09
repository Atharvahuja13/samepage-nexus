import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requireAnchor = pathToFileURL(path.join(ROOT, "package.json")).href;

test("a committed Relate graph reopens from the same persistent .rl file in a fresh process", (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "samepage-nexus-relate-persistence-"));
  const storePath = path.join(directory, "workspace.rl");
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const common = `
    import { createRequire } from 'node:module';
    const require = createRequire(${JSON.stringify(requireAnchor)});
    const { Database } = require('@relate/relate');
    const db = Database.open(process.env.NEXUS_TEST_STORE);
    const connection = db.connect();
  `;
  const write = `${common}
    connection.begin();
    connection.query("CREATE (d:Decision {id: 'durable-decision', title: 'Durable root'}), (t:Task {id: 'durable-task', title: 'Durable dependent'}), (t)-[:DEPENDS_ON {certainty: 'confirmed', evidenceId: 'durable-artifact'}]->(d)");
    connection.commit();
    console.log('committed');
  `;
  const read = `${common}
    const rows = connection.query("MATCH p=(d:Decision {id: 'durable-decision'})<-[:DEPENDS_ON*1..3]-(t:Task) RETURN p").rows;
    const hasTask = rows.some((row) => Array.isArray(row.p) && row.p.some((item) => item?.kind === 'node' && item.properties?.id === 'durable-task'));
    console.log(JSON.stringify({ hasTask, rowCount: rows.length }));
  `;
  const env = { ...process.env, NEXUS_TEST_STORE: storePath };
  assert.equal(execFileSync(process.execPath, ["--input-type=module", "-e", write], { cwd: ROOT, env, encoding: "utf8" }).trim(), "committed");
  assert.ok(existsSync(storePath));
  assert.ok(statSync(storePath).size > 0);
  const reopened = JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", read], { cwd: ROOT, env, encoding: "utf8" }).trim());
  assert.deepEqual(reopened, { hasTask: true, rowCount: 1 });
});
