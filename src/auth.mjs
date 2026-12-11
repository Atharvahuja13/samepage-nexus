import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DATA_DIR } from "./graph/relate.mjs";

const STORE = path.join(DATA_DIR, "users.json");
mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
const sessions = new Map();
const attempts = new Map();

function initialState() { return { users: [], invites: [], workspaces: [{ id: "helios-demo", name: "Project Helios", demo: true, ownerId: "demo" }] }; }

function readState() {
  if (!existsSync(STORE)) return initialState();
  try {
    const state = JSON.parse(readFileSync(STORE, "utf8"));
    state.invites ??= [];
    state.workspaces ??= [];
    state.users ??= [];
    return state;
  }
  catch { throw new Error("Local account data could not be read. Back up data/users.json before repairing it."); }
}

function writeState(state) {
  const temporary = `${STORE}.tmp`;
  writeFileSync(temporary, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(temporary, STORE);
}

function validatePassword(password) {
  return typeof password === "string" && password.length >= 12 && password.length <= 128;
}

function passwordRecord(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

function passwordMatches(password, record) {
  const actual = scryptSync(password, record.salt, 64);
  const expected = Buffer.from(record.hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function newSession(details) {
  const token = randomBytes(32).toString("base64url");
  const session = { ...details, createdAt: Date.now() };
  sessions.set(token, session);
  return { token, session };
}

export function createDemoSession(personId = "person-ari") {
  const allowed = new Set(["person-ari", "person-priya", "person-noah", "person-mei"]);
  if (!allowed.has(personId)) personId = "person-ari";
  return newSession({ demo: true, workspaceId: `helios-demo-${randomUUID()}`, userId: `demo:${personId}`, personId, displayName: personId === "person-ari" ? "Ari Chen" : personId === "person-priya" ? "Priya Rao" : personId === "person-noah" ? "Noah Lim" : "Mei Tan", role: "Workspace member" });
}

export function registerAccount({ name, password, inviteCode }) {
  const cleanName = String(name ?? "").trim().replace(/\s+/g, " ");
  if (cleanName.length < 2 || cleanName.length > 48) throw Object.assign(new Error("Use a name between 2 and 48 characters."), { status: 400 });
  if (!validatePassword(password)) throw Object.assign(new Error("Use a password between 12 and 128 characters."), { status: 400 });
  const state = readState();
  if (state.users.some((entry) => entry.name.toLowerCase() === cleanName.toLowerCase())) {
    throw Object.assign(new Error("An account already uses that name. Sign in or choose a different name."), { status: 409 });
  }
  const userId = `user-${randomUUID()}`;
  const personId = `person-${userId}`;
  let workspace = null;
  if (String(inviteCode ?? "").trim()) {
    const codeHash = createHash("sha256").update(String(inviteCode).trim().toUpperCase()).digest("hex");
    const invite = state.invites.find((entry) => entry.codeHash === codeHash && !entry.usedBy && Date.parse(entry.expiresAt) > Date.now());
    if (!invite) throw Object.assign(new Error("That invite code is invalid, expired, or already used."), { status: 400 });
    invite.usedBy = userId;
    workspace = state.workspaces.find((entry) => entry.id === invite.workspaceId);
    if (!workspace) throw Object.assign(new Error("That invite no longer points to an active workspace."), { status: 400 });
  } else {
    const workspaceId = `workspace-${randomUUID()}`;
    workspace = { id: workspaceId, name: `${cleanName}'s workspace`, ownerId: userId, demo: false };
    state.workspaces.push(workspace);
  }
  state.users.push({ id: userId, name: cleanName, password: passwordRecord(password), workspaceIds: [workspace.id], personId });
  writeState(state);
  return { ...newSession({ demo: false, workspaceId: workspace.id, userId, personId, displayName: cleanName, role: workspace.ownerId === userId ? "Workspace owner" : "Workspace member" }), user: { id: userId, name: cleanName }, workspace, joinedByInvite: workspace.ownerId !== userId };
}

export function loginAccount({ name, password, remoteAddress = "local" }) {
  const now = Date.now();
  const recent = (attempts.get(remoteAddress) ?? []).filter((time) => now - time < 60_000);
  if (recent.length >= 8) throw Object.assign(new Error("Too many sign-in attempts. Wait one minute and try again."), { status: 429 });
  recent.push(now); attempts.set(remoteAddress, recent);
  const state = readState();
  const user = state.users.find((entry) => entry.name.toLowerCase() === String(name ?? "").trim().toLowerCase());
  if (!user || typeof password !== "string" || !passwordMatches(password, user.password)) throw Object.assign(new Error("The name or password is not correct."), { status: 401 });
  const workspace = state.workspaces.find((entry) => entry.id === user.workspaceIds[0]);
  return { ...newSession({ demo: false, workspaceId: workspace.id, userId: user.id, personId: user.personId, displayName: user.name, role: workspace.ownerId === user.id ? "Workspace owner" : "Workspace member" }), user: { id: user.id, name: user.name }, workspace };
}

export function sessionForToken(token) {
  if (!token) return null;
  const session = sessions.get(token);
  if (!session || Date.now() - session.createdAt > 12 * 60 * 60 * 1000) {
    sessions.delete(token);
    return null;
  }
  return session;
}

export function destroySession(token) {
  if (token) sessions.delete(token);
}

export function getAccountState() { return readState(); }

export function switchDemoPerson(session, personId) {
  if (!session?.demo) throw Object.assign(new Error("Only the synthetic demo workspace can switch sample identities."), { status: 403 });
  const ids = new Set(["person-ari", "person-priya", "person-noah", "person-mei"]);
  if (!ids.has(personId)) throw Object.assign(new Error("Sample teammate not found."), { status: 404 });
  session.personId = personId;
  session.userId = `demo:${personId}`;
  session.displayName = personId === "person-ari" ? "Ari Chen" : personId === "person-priya" ? "Priya Rao" : personId === "person-noah" ? "Noah Lim" : "Mei Tan";
  return { displayName: session.displayName, userId: session.userId };
}

export function addWorkspaceToUser(userId, workspace) {
  const state = readState();
  const user = state.users.find((entry) => entry.id === userId);
  if (!user) throw Object.assign(new Error("Account not found."), { status: 404 });
  if (!user.workspaceIds.includes(workspace.id)) user.workspaceIds.push(workspace.id);
  state.workspaces.push(workspace);
  writeState(state);
}

export function createWorkspaceInvite(session) {
  if (!session || session.demo) throw Object.assign(new Error("Invites are unavailable in the synthetic demo."), { status: 403 });
  const state = readState();
  const member = state.users.find((entry) => entry.id === session.userId && entry.workspaceIds.includes(session.workspaceId));
  if (!member) throw Object.assign(new Error("This account cannot invite people to this workspace."), { status: 403 });
  const code = `NEXUS-${randomBytes(6).toString("hex").toUpperCase()}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  state.invites.push({ codeHash: createHash("sha256").update(code).digest("hex"), workspaceId: session.workspaceId, createdBy: session.userId, expiresAt, usedBy: null });
  writeState(state);
  return { code, expiresAt };
}

export function workspacesForSession(session) {
  if (session?.demo) return [{ id: session.workspaceId, name: "Project Helios", demo: true }];
  const state = readState();
  const user = state.users.find((entry) => entry.id === session?.userId);
  if (!user) return [];
  return state.workspaces.filter((workspace) => user.workspaceIds.includes(workspace.id));
}

export function readCookie(req, name = "nexus_session") {
  const cookie = req.headers.cookie ?? "";
  for (const entry of cookie.split(";")) {
    const [key, ...rest] = entry.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function sessionCookie(token, maxAge = 12 * 60 * 60) {
  return `nexus_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
