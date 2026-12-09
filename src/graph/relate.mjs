import { createRequire } from "node:module";
import { mkdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let relateModule;
try {
  relateModule = require("@relate/relate");
} catch (error) {
  error.message = `Relate could not be loaded. Run npm install to install the pinned native SDK. ${error.message}`;
  throw error;
}

export const RELATE_VERSION = require("@relate/relate/package.json").version;
export const { Database } = relateModule;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const DATA_DIR = path.join(ROOT, "data");
export const WORKSPACES_DIR = path.join(DATA_DIR, "workspaces");
mkdirSync(WORKSPACES_DIR, { recursive: true, mode: 0o700 });

const stores = new Map();

export function safeWorkspaceId(id) {
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
    throw new TypeError("Invalid workspace id");
  }
  return id;
}

export function workspaceStorePath(workspaceId) {
  return path.join(WORKSPACES_DIR, `${safeWorkspaceId(workspaceId)}.rl`);
}

export function openGraph(workspaceId) {
  const id = safeWorkspaceId(workspaceId);
  if (!stores.has(id)) {
    const storePath = workspaceStorePath(id);
    const db = Database.open(storePath);
    stores.set(id, { db, connection: db.connect(), storePath });
  }
  return stores.get(id);
}

export function openMemoryGraph() {
  const db = Database.open(":memory:");
  return { db, connection: db.connect(), storePath: ":memory:" };
}

export function queryRows(graph, cypher, params = {}) {
  return graph.connection.query(cypher, params).rows;
}

export function queryOne(graph, cypher, params = {}) {
  const rows = queryRows(graph, cypher, params);
  return rows.length ? rows[0] : null;
}

export function transact(graph, operation) {
  graph.connection.begin();
  try {
    const result = operation(graph.connection);
    graph.connection.commit();
    return result;
  } catch (error) {
    try { graph.connection.rollback(); } catch { /* transaction already ended */ }
    throw error;
  }
}

export function graphFileInfo(graph) {
  try {
    const stats = statSync(graph.storePath);
    return { path: graph.storePath, bytes: stats.size };
  } catch {
    return { path: graph.storePath, bytes: 0 };
  }
}

export function resetOpenStoresForTests() {
  stores.clear();
}
