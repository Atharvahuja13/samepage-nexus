import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  createDemoSession, createWorkspaceInvite, destroySession, getAccountState, loginAccount, readCookie,
  registerAccount, sessionCookie, sessionForToken, switchDemoPerson, workspacesForSession,
  addWorkspaceToUser
} from "./auth.mjs";
import { DATA_DIR, openGraph, graphFileInfo, RELATE_VERSION } from "./graph/relate.mjs";
import { ensureDemoSeed, ensureWorkspaceSeed } from "./graph/seed.mjs";
import {
  acknowledgeNotification, approveDecision, askGraph, changeDecision, createDecision, createScenario, createTask, exportGraphPack,
  getHistory, getMap, getOverview, importGraphPack, resolveContradiction, runRipple,
  scanContradictions, updateTask
} from "./graph/service.mjs";
import { CYPHER } from "./graph/queries.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const DEFAULT_PORT = Number(process.env.PORT ?? 4173);
const RIPPLE_PREVIEW_TTL_MS = 5 * 60 * 1000;
const MAX_RIPPLE_PREVIEWS = 2048;
const ripplePreviews = new Map();
const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".png": "image/png"
};

function setHeaders(res, isApi = false) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  res.setHeader("Cache-Control", isApi ? "no-store" : "no-cache");
}

function json(res, status, data, extraHeaders = {}) {
  setHeaders(res, true);
  res.writeHead(status, { "Content-Type": MIME[".json"], ...extraHeaders });
  res.end(JSON.stringify(data));
}

function sendError(res, error) {
  if (res.headersSent) return res.destroy();
  const status = Number(error?.status) || 500;
  const message = status >= 500 ? "Something went wrong while reading the local graph. Check the terminal for the error details." : error.message;
  json(res, status, { error: message });
}

function cookieFor(token) { return { "Set-Cookie": sessionCookie(token) }; }

function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(origin);
    const local = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    return local && parsed.protocol === "http:" && Number(parsed.port) === Number(req.socket.localPort);
  } catch { return false; }
}

async function readJson(req, limit = 128 * 1024) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error("Request is too large."), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 }); }
}

function graphFor(session) {
  if (!session?.workspaceId) throw Object.assign(new Error("Workspace not selected."), { status: 401 });
  const allowed = workspacesForSession(session).some((workspace) => workspace.id === session.workspaceId);
  if (!allowed) throw Object.assign(new Error("This account cannot access that workspace."), { status: 403 });
  return openGraph(session.workspaceId);
}

function startDemoGraph(workspaceId) {
  const graph = openGraph(workspaceId);
  ensureDemoSeed(graph);
  return graph;
}

function ensureSession(req) {
  const token = readCookie(req);
  const session = sessionForToken(token);
  if (!session) throw Object.assign(new Error("Sign in or open the sample workspace to continue."), { status: 401 });
  return { token, session };
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]));
  }
  return value;
}

function rippleSnapshotHash(ripple) {
  const snapshot = {
    decision: ripple.decision,
    impacts: [...ripple.impacts].sort((a, b) => String(a.id).localeCompare(String(b.id))),
    evidence: [...ripple.evidence].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  };
  return createHash("sha256").update(JSON.stringify(canonicalize(snapshot))).digest("hex");
}

function pruneRipplePreviews(now = Date.now()) {
  for (const [key, preview] of ripplePreviews) {
    if (preview.expiresAt <= now) ripplePreviews.delete(key);
  }
  while (ripplePreviews.size > MAX_RIPPLE_PREVIEWS) {
    ripplePreviews.delete(ripplePreviews.keys().next().value);
  }
}

function issueRipplePreview(sessionToken, session, ripple) {
  const now = Date.now();
  pruneRipplePreviews(now);
  const previewToken = randomBytes(32).toString("base64url");
  ripplePreviews.set(previewToken, {
    sessionToken,
    userId: session.userId,
    workspaceId: session.workspaceId,
    decisionId: ripple.decision.id,
    proposedValue: ripple.proposedValue,
    snapshotHash: rippleSnapshotHash(ripple),
    expiresAt: now + RIPPLE_PREVIEW_TTL_MS
  });
  pruneRipplePreviews(now);
  return previewToken;
}

function serveStatic(req, res, url) {
  const pathname = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  const file = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!file.startsWith(`${PUBLIC_DIR}${path.sep}`) && file !== path.join(PUBLIC_DIR, "index.html")) {
    res.writeHead(403); return res.end();
  }
  if (!existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404); return res.end("Not found");
  }
  setHeaders(res, false);
  res.setHeader("Content-Type", MIME[path.extname(file)] ?? "application/octet-stream");
  res.writeHead(200);
  createReadStream(file).pipe(res);
}

function createRippleNotifications(graph, ripple) {
  const notified = new Set();
  const previous = graph.connection.query("MATCH (prior:Decision)-[:SUPERSEDED_BY]->(current:Decision {id: $decisionId}) RETURN prior", { decisionId: ripple.decision.id }).rows[0]?.prior?.properties;
  for (const impact of ripple.impacts) {
    const owners = graph.connection.query(CYPHER.owners, { workId: impact.id }).rows;
    for (const row of owners) {
      const person = row.person?.properties;
      if (!person?.userId || notified.has(`${person.userId}:${impact.id}`)) continue;
      notified.add(`${person.userId}:${impact.id}`);
      graph.connection.query("MATCH (p:Person {id: $personId}) CREATE (n:Notification {id: $id, userId: $userId, kind: 'decision_ripple', status: 'pending', title: 'A decision may affect your work', body: $body, createdAt: $now, workId: $workId, decisionId: $decisionId, previousValue: $previousValue, proposedValue: $proposedValue}), (p)-[:RECEIVES]->(n)", {
        personId: person.id, id: `notification-${randomUUID()}`, userId: person.userId,
        body: `“${impact.title}” is connected to the updated decision. Review the cited dependency path.`,
        now: new Date().toISOString(), workId: impact.id, decisionId: ripple.decision.id,
        previousValue: previous?.value ?? null, proposedValue: ripple.proposedValue
      });
    }
  }
}

function workspaceLabel(session) {
  const workspaces = workspacesForSession(session);
  return workspaces.find((workspace) => workspace.id === session.workspaceId)?.name ?? "Workspace";
}

async function handleApi(req, res, url) {
  if (req.method !== "GET" && !originAllowed(req)) return json(res, 403, { error: "This request did not come from the local app." });
  if (req.method === "GET" && url.pathname === "/api/health") return json(res, 200, { ok: true, offline: true, relateVersion: RELATE_VERSION });

  if (req.method === "POST" && url.pathname === "/api/demo/start") {
    const body = await readJson(req);
    ensureDemoSeed(openGraph("helios-demo"));
    const demo = createDemoSession(body.personId);
    startDemoGraph(demo.session.workspaceId);
    return json(res, 200, { identity: { name: demo.session.displayName, demo: true }, workspace: { id: demo.session.workspaceId, name: "Project Helios" } }, cookieFor(demo.token));
  }

  if (req.method === "POST" && url.pathname === "/api/auth/register") {
    const body = await readJson(req);
    const created = registerAccount(body);
    const graph = openGraph(created.session.workspaceId);
    ensureWorkspaceSeed(graph, { workspaceId: created.session.workspaceId, name: created.workspace.name, ownerId: created.session.userId, ownerName: created.session.displayName, personId: created.session.personId });
    const personExists = graph.connection.query("MATCH (p:Person {id: $personId}) RETURN p", { personId: created.session.personId }).rows.length > 0;
    if (!personExists) graph.connection.query("MATCH (project:Project) CREATE (person:Person {id: $personId, userId: $userId, name: $name, role: 'Workspace member', initials: $initials, color: '#7289df'}), (person)-[:BELONGS_TO]->(project)", {
      personId: created.session.personId, userId: created.session.userId, name: created.session.displayName,
      initials: created.session.displayName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()
    });
    return json(res, 201, { identity: { name: created.session.displayName }, workspace: created.workspace, joinedByInvite: created.joinedByInvite }, cookieFor(created.token));
  }

  if (req.method === "POST" && url.pathname === "/api/auth/login") {
    const body = await readJson(req);
    const created = loginAccount({ ...body, remoteAddress: req.socket.remoteAddress ?? "local" });
    return json(res, 200, { identity: { name: created.session.displayName }, workspace: created.workspace }, cookieFor(created.token));
  }

  if (req.method === "POST" && url.pathname === "/api/auth/logout") {
    const token = readCookie(req);
    destroySession(token);
    return json(res, 200, { ok: true }, { "Set-Cookie": sessionCookie("", 0) });
  }

  const { token, session } = ensureSession(req);
  const graph = graphFor(session);

  if (req.method === "GET" && url.pathname === "/api/state") {
    return json(res, 200, {
      ...getOverview(graph, session.userId),
      identity: { name: session.displayName, userId: session.userId, personId: session.personId, demo: session.demo },
      workspaceName: workspaceLabel(session), workspaces: workspacesForSession(session), relateVersion: RELATE_VERSION
    });
  }
  if (req.method === "GET" && url.pathname === "/api/map") return json(res, 200, getMap(graph));
  if (req.method === "GET" && url.pathname === "/api/graph/info") return json(res, 200, { ...graphFileInfo(graph), relateVersion: RELATE_VERSION, schema: "samepage-nexus/1" });
  if (req.method === "GET" && url.pathname === "/api/decisions/history") {
    const id = url.searchParams.get("id");
    return json(res, 200, { history: getHistory(graph, id) });
  }
  if (req.method === "GET" && url.pathname === "/api/scenarios") {
    const rows = graph.connection.query(
      "MATCH (s:Scenario {ownerUserId: $ownerUserId})-[:OVERRIDES]->(branch:Decision) RETURN s, branch ORDER BY s.createdAt DESC",
      { ownerUserId: session.userId }
    ).rows;
    const scenarios = rows.map(({ s, branch }) => {
      const record = s.properties; const branchDecision = branch.properties;
      const baseline = runRipple(graph, record.baseDecisionId, record.baselineValue);
      const alternative = runRipple(graph, branchDecision.id, record.candidateValue);
      return { ...record, baselineCount: baseline.totalCount, alternativeCount: alternative.totalCount, baselineRework: baseline.reworkCount, alternativeRework: alternative.reworkCount, branchDecisionId: branchDecision.id };
    });
    return json(res, 200, { scenarios });
  }
  if (req.method === "GET" && url.pathname === "/api/graph/pack") {
    const pack = exportGraphPack(graph);
    const safeDate = new Date().toISOString().slice(0, 10);
    return json(res, 200, pack, { "Content-Disposition": `attachment; filename="samepage-nexus-${safeDate}.nexus-graph.json"` });
  }

  if (req.method === "POST" && url.pathname === "/api/demo/person") {
    if (!session.demo) return json(res, 403, { error: "Identity switching is limited to synthetic sample data." });
    const body = await readJson(req); const identity = switchDemoPerson(session, body.personId);
    return json(res, 200, { identity });
  }
  if (req.method === "POST" && url.pathname === "/api/workspace/switch") {
    const body = await readJson(req);
    if (!workspacesForSession(session).some((workspace) => workspace.id === body.workspaceId)) return json(res, 403, { error: "This account cannot access that workspace." });
    session.workspaceId = body.workspaceId;
    return json(res, 200, { workspaceName: workspaceLabel(session) });
  }
  if (req.method === "POST" && url.pathname === "/api/workspace/invite") {
    return json(res, 201, createWorkspaceInvite(session));
  }
  if (req.method === "POST" && url.pathname === "/api/decision/ripple") {
    const body = await readJson(req);
    const ripple = runRipple(graph, body.decisionId, body.proposedValue);
    const previewToken = issueRipplePreview(token, session, ripple);
    return json(res, 200, { ...ripple, previewToken });
  }
  if (req.method === "POST" && url.pathname === "/api/decision/change") {
    const body = await readJson(req);
    const previewToken = typeof body.previewToken === "string" ? body.previewToken.trim() : "";
    if (!previewToken) return json(res, 400, { error: "Preview this decision change before confirming it." });
    const preview = ripplePreviews.get(previewToken);
    if (preview) ripplePreviews.delete(previewToken);
    if (!preview || preview.expiresAt <= Date.now()) return json(res, 409, { error: "This preview expired or was already used. Preview the change again." });
    if (preview.sessionToken !== token || preview.userId !== session.userId || preview.workspaceId !== session.workspaceId) {
      return json(res, 403, { error: "This preview belongs to a different session or workspace." });
    }
    const requestedValue = String(body.value ?? "").trim();
    if (body.decisionId !== preview.decisionId || requestedValue !== preview.proposedValue) {
      return json(res, 409, { error: "The decision or proposed value changed after preview. Preview it again." });
    }
    let currentRipple;
    try {
      currentRipple = runRipple(graph, preview.decisionId, preview.proposedValue);
    } catch (error) {
      if (error?.status === 404) return json(res, 409, { error: "The decision changed after preview. Preview it again." });
      throw error;
    }
    if (rippleSnapshotHash(currentRipple) !== preview.snapshotHash) {
      return json(res, 409, { error: "The project graph changed after preview. Review a fresh impact analysis before confirming." });
    }
    const ripple = changeDecision(graph, { ...body, actorName: session.displayName, actorUserId: session.userId, personId: session.personId });
    createRippleNotifications(graph, ripple);
    return json(res, 200, ripple);
  }
  const decisionApprovalMatch = url.pathname.match(/^\/api\/decisions\/([^/]+)\/approve$/);
  if (req.method === "POST" && decisionApprovalMatch) {
    const decision = approveDecision(graph, {
      decisionId: decodeURIComponent(decisionApprovalMatch[1]),
      actorName: session.displayName,
      actorUserId: session.userId,
      personId: session.personId
    });
    return json(res, 200, { decision });
  }
  if (req.method === "POST" && url.pathname === "/api/decisions") {
    const body = await readJson(req);
    const decision = createDecision(graph, {
      ...body,
      actorName: session.displayName,
      actorUserId: session.userId,
      personId: session.personId
    });
    return json(res, 201, { decision });
  }
  if (req.method === "POST" && url.pathname === "/api/tasks") {
    const body = await readJson(req);
    const ownerPersonId = body.ownerPersonId ?? session.personId;
    const ownerRow = graph.connection.query("MATCH (p:Person {id: $id}) RETURN p", { id: ownerPersonId }).rows[0];
    if (!ownerRow) return json(res, 400, { error: "Choose a teammate in this workspace." });
    const ownerUserId = ownerRow.p?.properties?.userId;
    if (session.demo) {
      if (!new Set(["demo:person-ari", "demo:person-priya", "demo:person-noah", "demo:person-mei"]).has(ownerUserId)) return json(res, 400, { error: "Choose a sample teammate in this workspace." });
    } else {
      const workspaceUsers = new Set(getAccountState().users.filter((user) => user.workspaceIds.includes(session.workspaceId)).map((user) => user.id));
      if (!ownerUserId || !workspaceUsers.has(ownerUserId)) return json(res, 400, { error: "Choose a teammate who belongs to this workspace." });
    }
    const task = createTask(graph, { ...body, ownerPersonId, actorPersonId: session.personId, actorName: session.displayName });
    return json(res, 201, { task });
  }
  const taskUpdateMatch = url.pathname.match(/^\/api\/tasks\/([^/]+)$/);
  if (req.method === "PATCH" && taskUpdateMatch) {
    const body = await readJson(req);
    const task = updateTask(graph, { ...body, taskId: decodeURIComponent(taskUpdateMatch[1]), actorName: session.displayName });
    return json(res, 200, { task });
  }
  if (req.method === "POST" && url.pathname === "/api/graph/ask") {
    const body = await readJson(req);
    return json(res, 200, askGraph(graph, body.question));
  }
  if (req.method === "POST" && url.pathname === "/api/contradictions/scan") return json(res, 200, scanContradictions(graph));
  const resolveMatch = url.pathname.match(/^\/api\/contradictions\/([^/]+)\/resolve$/);
  if (req.method === "POST" && resolveMatch) {
    const body = await readJson(req);
    return json(res, 200, resolveContradiction(graph, { ...body, contradictionId: decodeURIComponent(resolveMatch[1]), actorUserId: session.userId }));
  }
  const acknowledgeMatch = url.pathname.match(/^\/api\/notifications\/([^/]+)\/ack$/);
  if (req.method === "POST" && acknowledgeMatch) {
    return json(res, 200, acknowledgeNotification(graph, { notificationId: decodeURIComponent(acknowledgeMatch[1]), userId: session.userId, personId: session.personId }));
  }
  if (req.method === "POST" && url.pathname === "/api/scenarios") {
    const body = await readJson(req);
    const result = createScenario(graph, { ...body, actorUserId: session.userId, actorName: session.displayName });
    return json(res, 201, result);
  }
  if (req.method === "POST" && url.pathname === "/api/graph/pack/import") {
    if (session.demo) return json(res, 403, { error: "Create a private account before importing another project." });
    const body = await readJson(req, 8 * 1024 * 1024);
    const currentUser = getAccountState().users.find((user) => user.id === session.userId);
    const newWorkspaceId = `import-${randomUUID()}`;
    const name = String(body.pack?.nodes?.find((node) => node.labels?.includes("Project"))?.properties?.title ?? "Imported project").slice(0, 60);
    const workspace = { id: newWorkspaceId, name: `${name} (import)`, ownerId: session.userId, demo: false };
    addWorkspaceToUser(session.userId, workspace);
    const importedGraph = openGraph(newWorkspaceId);
    importGraphPack(importedGraph, body.pack);
    const person = importedGraph.connection.query("MATCH (p:Person {id: $id}) RETURN p", { id: currentUser.personId }).rows[0];
    if (!person) importedGraph.connection.query("CREATE (p:Person {id: $id, userId: $userId, name: $name, role: 'Workspace owner', initials: $initials, color: '#7289df'})", { id: currentUser.personId, userId: session.userId, name: currentUser.name, initials: currentUser.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() });
    session.workspaceId = newWorkspaceId;
    return json(res, 201, { workspace: { id: newWorkspaceId, name: workspace.name }, message: "Imported into a separate local Relate store." });
  }

  return json(res, 404, { error: "API route not found." });
}

export async function startServer({ demo = false, port = DEFAULT_PORT } = {}) {
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  if (demo) ensureDemoSeed(openGraph("helios-demo"));
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host ?? "127.0.0.1"}`);
      if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
      if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405); return res.end(); }
      return serveStatic(req, res, url);
    } catch (error) {
      if (error?.status && error.status < 500) return sendError(res, error);
      console.error("[samepage-nexus]", error);
      return sendError(res, error);
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  console.log(`SamePage Nexus is ready at http://127.0.0.1:${address.port}`);
  console.log(`Relate ${RELATE_VERSION} · local-only · no external API keys`);
  console.log("Sample Project Helios uses an isolated, file-backed Relate graph per browser session.");
  console.log(`Canonical synthetic seed: ${path.relative(ROOT, path.join(DATA_DIR, "workspaces", "helios-demo.rl"))}.`);
  console.log(`Private workspace stores are persistent Relate files in ${path.relative(ROOT, path.join(DATA_DIR, "workspaces"))}.`);
  console.log("For another device, use npm run start on that device; this server only listens on loopback.");
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer({ demo: process.argv.includes("--demo") }).catch((error) => { console.error(error); process.exitCode = 1; });
}
