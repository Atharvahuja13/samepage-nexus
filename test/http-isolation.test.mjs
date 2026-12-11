import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let fixtureRoot;
let server;
let baseUrl;

async function requestJson(route, { method = "GET", body, cookie, origin } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const json = await response.json();
  const setCookie = response.headers.get("set-cookie");
  return { response, json, cookie: setCookie?.split(";", 1)[0] };
}

describe("local HTTP authentication and workspace boundaries", () => {
  before(async () => {
    fixtureRoot = mkdtempSync(path.join(os.tmpdir(), "samepage-nexus-http-test-"));
    cpSync(path.join(ROOT, "src"), path.join(fixtureRoot, "src"), { recursive: true });
    cpSync(path.join(ROOT, "public"), path.join(fixtureRoot, "public"), { recursive: true });
    cpSync(path.join(ROOT, "package.json"), path.join(fixtureRoot, "package.json"));
    symlinkSync(path.join(ROOT, "node_modules"), path.join(fixtureRoot, "node_modules"), "dir");
    const serverModule = pathToFileURL(path.join(fixtureRoot, "src", "server.mjs")).href;
    const { startServer } = await import(`${serverModule}?suite=${Date.now()}`);
    server = await startServer({ demo: true, port: 0 });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server?.listening) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    if (fixtureRoot) rmSync(fixtureRoot, { recursive: true, force: true });
  });

  test("serves offline health and rejects requests from another origin", async () => {
    const health = await requestJson("/api/health");
    assert.equal(health.response.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.offline, true);
    assert.equal(health.json.relateVersion, "1.5.0");
    assert.equal(server.address().address, "127.0.0.1", "the service binds only to loopback");

    const blocked = await requestJson("/api/demo/start", {
      method: "POST",
      body: {},
      origin: "https://untrusted.example"
    });
    assert.equal(blocked.response.status, 403);
  });

  test("requires a session and keeps sample identity switching on synthetic data", async () => {
    const anonymous = await requestJson("/api/state");
    assert.equal(anonymous.response.status, 401);

    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    assert.equal(demo.response.status, 200);
    assert.match(demo.cookie, /^nexus_session=/);
    assert.match(demo.response.headers.get("set-cookie"), /HttpOnly/);
    assert.match(demo.response.headers.get("set-cookie"), /SameSite=Strict/);

    const state = await requestJson("/api/state", { cookie: demo.cookie });
    assert.equal(state.response.status, 200);
    assert.equal(state.json.identity.demo, true);
    assert.equal(state.json.workspaceName, "Project Helios");
    assert.ok(state.json.tasks.length >= 5);
    assert.ok(state.json.decisions.length >= 4);
    assert.ok(state.json.graph.bytes > 0);
    assert.ok(existsSync(state.json.graph.path), "the demonstration graph is stored in a persistent Relate file");
    assert.ok(state.json.graph.path.endsWith(".rl"));

    const switched = await requestJson("/api/demo/person", {
      method: "POST", body: { personId: "person-priya" }, cookie: demo.cookie
    });
    assert.equal(switched.response.status, 200);
    assert.equal(switched.json.identity.displayName, "Priya Rao");

    const forbiddenImport = await requestJson("/api/graph/pack/import", {
      method: "POST", body: { pack: { format: "samepage-nexus-graph-pack", version: 1, nodes: [], relationships: [] } }, cookie: demo.cookie
    });
    assert.equal(forbiddenImport.response.status, 403, "sample data cannot be overwritten through import");
  });

  test("gives each sample session a separate persistent Relate workspace", async () => {
    const first = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const second = await requestJson("/api/demo/start", { method: "POST", body: {} });
    assert.equal(first.response.status, 200);
    assert.equal(second.response.status, 200);
    assert.notEqual(first.cookie, second.cookie);

    const firstState = await requestJson("/api/state", { cookie: first.cookie });
    const secondState = await requestJson("/api/state", { cookie: second.cookie });
    assert.equal(firstState.response.status, 200);
    assert.equal(secondState.response.status, 200);
    assert.notEqual(firstState.json.workspaces[0].id, secondState.json.workspaces[0].id);
    assert.notEqual(firstState.json.graph.path, secondState.json.graph.path);
    for (const state of [firstState, secondState]) {
      assert.ok(state.json.graph.path.endsWith(".rl"));
      assert.ok(state.json.graph.bytes > 0);
      assert.ok(existsSync(state.json.graph.path));
      assert.ok(state.json.decisions.some((decision) => decision.id === "decision-auth-v1"));
    }

    const preview = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: first.cookie,
      body: { decisionId: "decision-auth-v1", proposedValue: "Passkey sign-in" }
    });
    assert.equal(preview.response.status, 200);
    assert.ok(preview.json.previewToken);

    const mutation = await requestJson("/api/decision/change", {
      method: "POST",
      body: {
        decisionId: "decision-auth-v1",
        value: "Passkey sign-in",
        reason: "This isolated session is checking a different pilot choice.",
        previewToken: preview.json.previewToken
      },
      cookie: first.cookie
    });
    assert.equal(mutation.response.status, 200);
    const firstAfter = await requestJson("/api/state", { cookie: first.cookie });
    const secondAfter = await requestJson("/api/state", { cookie: second.cookie });
    assert.ok(firstAfter.json.decisions.some((decision) => decision.id === mutation.json.decision.id));
    assert.equal(firstAfter.json.decisions.find((decision) => decision.id === mutation.json.decision.id).properties.value, "Passkey sign-in");
    const rippleNotice = firstAfter.json.notifications.find((notification) => notification.properties?.kind === "decision_ripple");
    assert.ok(rippleNotice);
    assert.equal(rippleNotice.properties.decisionId, mutation.json.decision.id);
    assert.equal(rippleNotice.properties.previousValue, "Email magic link");
    assert.equal(rippleNotice.properties.proposedValue, "Passkey sign-in");
    assert.ok(secondAfter.json.decisions.some((decision) => decision.id === "decision-auth-v1"));
    assert.equal(secondAfter.json.decisions.find((decision) => decision.id === "decision-auth-v1").properties.value, "Email magic link");
    assert.ok(!secondAfter.json.decisions.some((decision) => decision.id === mutation.json.decision.id), "a write in one demo session is invisible to the other");
  });

  test("keeps alternate-reality branches private to their creating workspace identity", async () => {
    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const state = await requestJson("/api/state", { cookie: demo.cookie });
    const decision = state.json.decisions.find((row) => row.id === "decision-auth-v1");
    assert.ok(decision);

    const created = await requestJson("/api/scenarios", {
      method: "POST",
      cookie: demo.cookie,
      body: {
        decisionId: decision.id,
        value: "Passkey sign-in",
        name: "Private passkey branch",
        reason: "Compare the work before changing the approved position."
      }
    });
    assert.equal(created.response.status, 201);

    const ownerList = await requestJson("/api/scenarios", { cookie: demo.cookie });
    assert.equal(ownerList.response.status, 200);
    assert.equal(ownerList.json.scenarios.length, 1);
    assert.equal(ownerList.json.scenarios[0].ownerUserId, state.json.identity.userId);

    const switched = await requestJson("/api/demo/person", {
      method: "POST", body: { personId: "person-priya" }, cookie: demo.cookie
    });
    assert.equal(switched.response.status, 200);
    const teammateList = await requestJson("/api/scenarios", { cookie: demo.cookie });
    assert.equal(teammateList.response.status, 200);
    assert.deepEqual(teammateList.json.scenarios, []);
  });

  test("preserves decision evidence and requires each owner to acknowledge the exact active version", async () => {
    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    assert.equal(demo.response.status, 200);
    const request = (route, options) => requestJson(route, { cookie: demo.cookie, ...options });
    const switchTo = async (personId) => {
      const switched = await request("/api/demo/person", { method: "POST", body: { personId } });
      assert.equal(switched.response.status, 200);
    };
    const change = async (decisionId, value) => {
      const preview = await request("/api/decision/ripple", { method: "POST", body: { decisionId, proposedValue: value } });
      assert.equal(preview.response.status, 200);
      return request("/api/decision/change", {
        method: "POST",
        body: { decisionId, value, previewToken: preview.json.previewToken, reason: "The pilot acceptance rule changed." }
      });
    };
    const lookup = async (decisionId, workId) => {
      const state = await request("/api/state");
      return state.json.notifications.find((item) => item.properties.decisionId === decisionId && item.properties.workId === workId);
    };
    const review = (id) => request(`/api/notifications/${id}/review`);
    const acknowledge = (id, decisionId, decisionVersion) => request(`/api/notifications/${id}/ack`, {
      method: "POST", body: { decisionId, decisionVersion }
    });

    const second = await change("decision-callback-contract", "Passkey callback");
    assert.equal(second.response.status, 200);
    const secondId = second.json.decision.id;
    await switchTo("person-mei");
    const meiV2 = await lookup(secondId, "task-qa-freeze");
    assert.ok(meiV2, "a two-hop task owner receives a notice on the new revision");
    assert.equal(meiV2.properties.decisionVersion, 2);
    assert.equal(meiV2.reviewState, "current");
    const savedV2 = await review(meiV2.id);
    assert.equal(savedV2.response.status, 200);
    assert.equal(savedV2.json.canAcknowledge, true);
    assert.equal(savedV2.json.proof.decision.previousValue, "Magic-link return token");
    assert.equal(savedV2.json.proof.decision.value, "Passkey callback");
    assert.deepEqual(savedV2.json.proof.path.filter((item) => item.kind === "node").map(({ id }) => id),
      [secondId, "task-mobile-build", "task-qa-freeze"]);
    assert.ok(savedV2.json.proof.sources.some((item) => item.evidenceId === "artifact-scope-a" && item.quote.includes("Friday at 16:00")));
    assert.equal((await acknowledge(meiV2.id)).response.status, 409, "an unbound request cannot finish the review");
    assert.equal((await acknowledge(meiV2.id, secondId, 3)).response.status, 409, "a different version cannot finish the review");

    await switchTo("person-priya");
    assert.equal((await review(meiV2.id)).response.status, 404, "only the recipient can read a notice through its review endpoint");
    assert.equal((await acknowledge(meiV2.id, secondId, 2)).response.status, 404, "a teammate cannot acknowledge on behalf of the owner");
    const priyaV2 = await lookup(secondId, "task-mobile-build");
    assert.ok(priyaV2);
    const priyaReceipt = await acknowledge(priyaV2.id, secondId, 2);
    assert.equal(priyaReceipt.response.status, 200);

    await switchTo("person-ari");
    const updated = await request("/api/tasks/task-qa-freeze", {
      method: "PATCH", body: { title: "Run the renamed partner QA task" }
    });
    assert.equal(updated.response.status, 200);
    const third = await change(secondId, "Device-bound session callback");
    assert.equal(third.response.status, 200);
    const thirdId = third.json.decision.id;
    assert.equal((await change(secondId, "Stale-tab conflicting callback")).response.status, 409,
      "a preview of a superseded version cannot fork current history");

    await switchTo("person-mei");
    const oldReview = await review(meiV2.id);
    assert.equal(oldReview.json.notification.reviewState, "superseded");
    assert.equal(oldReview.json.canAcknowledge, false);
    assert.deepEqual(oldReview.json.proof, savedV2.json.proof, "later task edits and decision versions do not rewrite the historical proof");
    assert.equal((await acknowledge(meiV2.id, secondId, 2)).response.status, 409, "even exact input cannot acknowledge a superseded review");
    const meiV3 = await lookup(thirdId, "task-qa-freeze");
    assert.equal(meiV3.properties.status, "pending", "an old notice cannot satisfy the new owner review");
    const proofV3 = await review(meiV3.id);
    assert.equal(proofV3.json.proof.task.title, "Run the renamed partner QA task");
    assert.equal(proofV3.json.proof.decision.version, 3);

    const receipt = await acknowledge(meiV3.id, thirdId, 3);
    assert.equal(receipt.response.status, 200);
    assert.equal(receipt.json.decisionId, thirdId);
    assert.equal(receipt.json.decisionVersion, 3);
    const retry = await acknowledge(meiV3.id, thirdId, 3);
    assert.equal(retry.json.acknowledgementId, receipt.json.acknowledgementId, "retries reuse the same revision-bound receipt");
    const graph = await request("/api/map");
    assert.ok(graph.json.edges.some((edge) => edge.source === receipt.json.acknowledgementId && edge.type === "ABOUT" && edge.target === thirdId));
    assert.ok(graph.json.edges.some((edge) => edge.source === receipt.json.acknowledgementId && edge.type === "ABOUT" && edge.target === meiV3.id));

    await switchTo("person-priya");
    const historical = await review(priyaV2.id);
    assert.equal(historical.json.acknowledgement.id, priyaReceipt.json.acknowledgementId);
    assert.equal(historical.json.acknowledgement.properties.decisionVersion, 2);
    assert.equal((await lookup(thirdId, "task-mobile-build")).properties.status, "pending");
  });

  test("isolates registered workspaces and persists password hashes instead of plaintext", async () => {
    const a = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "  Avery   One  ", password: "Private-Password-101" }
    });
    const b = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Blake Two", password: "Private-Password-202" }
    });
    assert.equal(a.response.status, 201);
    assert.equal(b.response.status, 201);
    assert.equal(a.json.workspace.name, "Avery One's workspace", "registration normalizes leading, trailing, and repeated whitespace");
    assert.ok(a.cookie && b.cookie);
    assert.notEqual(a.json.workspace.id, b.json.workspace.id);

    const aState = await requestJson("/api/state", { cookie: a.cookie });
    const bState = await requestJson("/api/state", { cookie: b.cookie });
    assert.equal(aState.response.status, 200);
    assert.equal(bState.response.status, 200);
    assert.equal(aState.json.workspaceName, "Avery One's workspace");
    assert.equal(bState.json.workspaceName, "Blake Two's workspace");
    assert.notEqual(aState.json.project.id, bState.json.project.id);
    assert.deepEqual(aState.json.workspaces.map((workspace) => workspace.id), [a.json.workspace.id]);
    assert.deepEqual(bState.json.workspaces.map((workspace) => workspace.id), [b.json.workspace.id]);

    const crossWorkspace = await requestJson("/api/workspace/switch", {
      method: "POST", body: { workspaceId: b.json.workspace.id }, cookie: a.cookie
    });
    assert.equal(crossWorkspace.response.status, 403);
    const stillA = await requestJson("/api/state", { cookie: a.cookie });
    assert.equal(stillA.json.workspaceName, "Avery One's workspace");
    assert.deepEqual(stillA.json.workspaces.map((workspace) => workspace.id), [a.json.workspace.id]);

    const usersPath = path.join(fixtureRoot, "data", "users.json");
    const usersStore = readFileSync(usersPath, "utf8");
    assert.ok(!usersStore.includes("Private-Password-101"));
    assert.ok(!usersStore.includes("Private-Password-202"));
    const savedUsers = JSON.parse(usersStore).users;
    assert.ok(savedUsers.every((user) => user.password?.salt && user.password?.hash));

    for (const registration of [a, b]) {
      const graphInfo = await requestJson("/api/graph/info", { cookie: registration.cookie });
      assert.equal(graphInfo.response.status, 200);
      assert.ok(graphInfo.json.bytes > 0);
      assert.ok(existsSync(graphInfo.json.path));
      assert.equal(statSync(graphInfo.json.path).isFile(), true);
    }
  });

  test("uses one-time, workspace-scoped invites and expires invalid invite attempts safely", async () => {
    const owner = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Casey Owner", password: "Owner-Password-303" }
    });
    const invite = await requestJson("/api/workspace/invite", { method: "POST", body: {}, cookie: owner.cookie });
    assert.equal(invite.response.status, 201);
    assert.match(invite.json.code, /^NEXUS-[A-F0-9]{12}$/);

    const member = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Drew Member", password: "Member-Password-404", inviteCode: invite.json.code }
    });
    assert.equal(member.response.status, 201);
    assert.equal(member.json.workspace.id, owner.json.workspace.id);
    assert.equal(member.json.joinedByInvite, true);

    const reuse = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Elliot Reuse", password: "Reuse-Password-505", inviteCode: invite.json.code }
    });
    assert.equal(reuse.response.status, 400);
    assert.match(reuse.json.error, /invalid, expired, or already used/i);
  });

  test("two invited accounts advance one review without crediting a superseded version", async () => {
    const register = (name, inviteCode) => requestJson("/api/auth/register", {
      method: "POST", body: { name, password: "Local-Team-Test-3031", inviteCode }
    });
    const alice = await register("Avery Team Lead");
    assert.equal(alice.response.status, 201);
    const post = (account, route, body) => requestJson(route, { method: "POST", cookie: account.cookie, body });
    const get = (account, route) => requestJson(route, { cookie: account.cookie });
    const invite = await post(alice, "/api/workspace/invite", {});
    const reviewer = await register("Jordan Reviewer", invite.json.code);
    assert.equal(reviewer.response.status, 201);
    assert.equal(alice.json.workspace.id, reviewer.json.workspace.id);
    const reviewerState = await get(reviewer, "/api/state");
    const started = await post(alice, "/api/decisions", {
      title: "Visibility test format", value: "Single fixed camera", reason: "Use the existing test recording.",
      evidenceText: "The team has a single fixed camera clip."
    });
    assert.equal(started.response.status, 201);
    const task = await post(alice, "/api/tasks", {
      title: "Validate camera coverage", dueAt: "2026-12-18", status: "planned",
      ownerPersonId: reviewerState.json.identity.personId, dependsOnDecisionId: started.json.decision.id,
      evidenceText: "Test coverage depends on the intended capture mode."
    });
    assert.equal(task.response.status, 201);
    const advance = async (from, value) => {
      const preview = await post(alice, "/api/decision/ripple", { decisionId: from.id, proposedValue: value });
      assert.equal(preview.response.status, 200);
      const saved = await post(alice, "/api/decision/change", {
        decisionId: from.id, value, previewToken: preview.json.previewToken, reason: "Approved capture plan changed."
      });
      assert.equal(saved.response.status, 200);
      return saved.json.decision;
    };
    const v2 = await advance(started.json.decision, "Two fixed cameras");
    const read = (account, id) => get(account, "/api/decisions/history?id=" + encodeURIComponent(id));
    const progressFor = (result, id) => result.json.reviewProgress.find((row) => row.decisionId === id);
    const first = await read(alice, v2.id);
    assert.equal(first.response.status, 200);
    assert.equal(progressFor(first, v2.id).pending, 1);
    assert.deepEqual(progressFor(first, v2.id).reviews, [{
      owner: "Jordan Reviewer", task: "Validate camera coverage", status: "pending", acknowledgedAt: null
    }]);
    const inbox = await get(reviewer, "/api/state");
    const notice = inbox.json.notifications.find((n) => n.properties.decisionId === v2.id && n.properties.workId === task.json.task.id);
    assert.ok(notice);
    const details = await get(reviewer, "/api/notifications/" + notice.id + "/review");
    assert.equal(details.response.status, 200);
    assert.equal(details.json.proof.decision.version, 2);
    const ack = await post(reviewer, "/api/notifications/" + notice.id + "/ack", { decisionId: v2.id, decisionVersion: 2 });
    assert.equal(ack.response.status, 200);
    const reviewed = progressFor(await read(alice, v2.id), v2.id);
    assert.equal(reviewed.acknowledged, 1);
    assert.equal(reviewed.pending, 0);
    assert.ok(reviewed.reviews[0].acknowledgedAt);
    assert.ok(!JSON.stringify(reviewed).includes(notice.id));
    assert.ok(!JSON.stringify(reviewed).includes("The team has"));
    const v3 = await advance(v2, "Walk-through recording");
    const later = await read(alice, v3.id);
    assert.equal(progressFor(later, v3.id).pending, 1);
    assert.equal(progressFor(later, v3.id).acknowledged, 0);
    assert.equal(progressFor(later, v2.id).acknowledged, 1);
    assert.equal(progressFor(later, v2.id).current, false);
    const v4 = await advance(v3, "Three fixed cameras");
    const finalHistory = await read(alice, v4.id);
    assert.equal(progressFor(finalHistory, v4.id).pending, 1);
    assert.equal(progressFor(finalHistory, v3.id).pending, 0);
    assert.equal(progressFor(finalHistory, v3.id).historical, 1);
    assert.equal(progressFor(finalHistory, v3.id).acknowledged, 0);
  });

  test("clears a logged-out session", async () => {
    const account = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Jordan Logout", password: "Logout-Password-606" }
    });
    const loggedOut = await requestJson("/api/auth/logout", { method: "POST", body: {}, cookie: account.cookie });
    assert.equal(loggedOut.response.status, 200);
    assert.match(loggedOut.response.headers.get("set-cookie"), /Max-Age=0/);
    const state = await requestJson("/api/state", { cookie: account.cookie });
    assert.equal(state.response.status, 401);
  });

  test("creates evidence-backed decisions and tasks, then edits task history safely", async () => {
    const account = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Morgan Author", password: "Author-Password-707" }
    });
    assert.equal(account.response.status, 201);
    const state = await requestJson("/api/state", { cookie: account.cookie });
    const decisionResult = await requestJson("/api/decisions", {
      method: "POST",
      cookie: account.cookie,
      body: {
        title: "Pilot authentication mode",
        topicKey: "auth-mode",
        value: "Email magic link",
        reason: "Use the flow already supported by the callback.",
        evidenceText: "The approved pilot brief requests email magic links."
      }
    });
    assert.equal(decisionResult.response.status, 201);
    const decision = decisionResult.json.decision;
    assert.ok(decision.id.startsWith("decision-"));
    assert.equal(decision.properties.status, "proposed");
    assert.equal(decision.properties.value, "Email magic link");

    const taskResult = await requestJson("/api/tasks", {
      method: "POST",
      cookie: account.cookie,
      body: {
        title: "Build the mobile callback screen",
        dueAt: "2026-12-15",
        status: "planned",
        ownerPersonId: state.json.identity.personId,
        dependsOnDecisionId: decision.id,
        commitmentKey: "mobile-callback-screen",
        evidenceText: "The mobile implementation plan calls for this callback screen."
      }
    });
    assert.equal(taskResult.response.status, 201);
    const task = taskResult.json.task;
    assert.ok(task.id.startsWith("task-"));
    assert.equal(task.properties.status, "planned");
    assert.equal(task.properties.dueAt, "2026-12-15");

    const graph = await requestJson("/api/map", { cookie: account.cookie });
    assert.equal(graph.json.nodes.filter((node) => node.labels?.includes("Task") && node.id === task.id).length, 1, "evidence must attach to the created task node rather than a duplicate with the same ID");
    const dependency = graph.json.edges.find((edge) => edge.source === task.id && edge.target === decision.id && edge.type === "DEPENDS_ON");
    assert.ok(dependency, "the task points to its prerequisite decision");
    assert.ok(dependency.properties.evidenceId);
    assert.ok(graph.json.edges.some((edge) => edge.source === state.json.identity.personId && edge.target === task.id && edge.type === "OWNS"));
    const taskEvidence = graph.json.nodes.find((node) => node.id === dependency.properties.evidenceId);
    assert.equal(taskEvidence.properties.quote, "The mobile implementation plan calls for this callback screen.");

    const ripple = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: account.cookie,
      body: { decisionId: decision.id, proposedValue: "Passkey sign-in" }
    });
    assert.equal(ripple.response.status, 200);
    const impact = ripple.json.impacts.find((item) => item.id === task.id);
    assert.ok(impact, "creating a decision reveals its dependent task through graph traversal");
    assert.equal(impact.hops, 1);
    assert.equal(impact.certainty, "confirmed");
    assert.ok(ripple.json.evidence.some((item) => item.id === dependency.properties.evidenceId));

    const updated = await requestJson(`/api/tasks/${encodeURIComponent(task.id)}`, {
      method: "PATCH", cookie: account.cookie,
      body: { title: "Build and verify the mobile callback screen", dueAt: "2026-12-16", status: "blocked", reason: "Waiting for the partner callback contract." }
    });
    assert.equal(updated.response.status, 200);
    assert.equal(updated.json.task.properties.title, "Build and verify the mobile callback screen");
    assert.equal(updated.json.task.properties.dueAt, "2026-12-16");
    assert.equal(updated.json.task.properties.status, "blocked");
    const updatedGraph = await requestJson("/api/map", { cookie: account.cookie });
    assert.equal(updatedGraph.json.nodes.filter((node) => node.labels?.includes("Task") && node.id === task.id).length, 1, "a task update must preserve the original task node");
    const updateEvidence = updatedGraph.json.nodes.find((node) => node.labels.includes("Artifact") && node.properties.quote === "Waiting for the partner callback contract.");
    assert.ok(updateEvidence, "task edits retain their reason as linked evidence");
    assert.ok(updatedGraph.json.edges.some((edge) => edge.source === updateEvidence.id && edge.target === task.id && edge.type === "EVIDENCES"));

    const cancelled = await requestJson(`/api/tasks/${encodeURIComponent(task.id)}`, {
      method: "PATCH", cookie: account.cookie, body: { status: "cancelled", reason: "The task is no longer required." }
    });
    assert.equal(cancelled.response.status, 200);
    const editCancelled = await requestJson(`/api/tasks/${encodeURIComponent(task.id)}`, {
      method: "PATCH", cookie: account.cookie, body: { title: "Should not edit a cancelled task" }
    });
    assert.equal(editCancelled.response.status, 409);
  });

  test("approves a current decision proposal and records the approver", async () => {
    const account = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Morgan Approver", password: "Approval-Password-909" }
    });
    assert.equal(account.response.status, 201);
    const proposal = await requestJson("/api/decisions", {
      method: "POST", cookie: account.cookie,
      body: {
        title: "Pilot data retention",
        topicKey: "retention-policy",
        value: "Keep pilot records for 30 days",
        evidenceText: "The signed pilot agreement specifies a 30-day retention period."
      }
    });
    assert.equal(proposal.response.status, 201);
    assert.equal(proposal.json.decision.properties.status, "proposed");
    const identity = await requestJson("/api/state", { cookie: account.cookie });
    assert.equal(identity.response.status, 200);

    const approved = await requestJson(`/api/decisions/${encodeURIComponent(proposal.json.decision.id)}/approve`, {
      method: "POST", cookie: account.cookie, body: {}
    });
    assert.equal(approved.response.status, 200);
    assert.equal(approved.json.decision.id, proposal.json.decision.id);
    assert.equal(approved.json.decision.properties.status, "approved");
    assert.equal(approved.json.decision.properties.approvedBy, "Morgan Approver");
    assert.equal(approved.json.decision.properties.approvedByUserId, approved.json.decision.properties.actorUserId);
    assert.ok(Date.parse(approved.json.decision.properties.approvedAt));

    const graph = await requestJson("/api/map", { cookie: account.cookie });
    assert.ok(graph.json.edges.some((edge) =>
      edge.source === identity.json.identity.personId &&
      edge.target === proposal.json.decision.id && edge.type === "APPROVED"
    ), "the approval is a typed relationship in the persistent graph");

    const repeatApproval = await requestJson(`/api/decisions/${encodeURIComponent(proposal.json.decision.id)}/approve`, {
      method: "POST", cookie: account.cookie, body: {}
    });
    assert.equal(repeatApproval.response.status, 409, "an already approved decision is not approved a second time");
  });

  test("detects conflicting task deadlines from linked evidence and tracks resolution acknowledgement", async () => {
    const account = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Taylor Deadline", password: "Deadline-Password-808" }
    });
    assert.equal(account.response.status, 201);
    const state = await requestJson("/api/state", { cookie: account.cookie });
    const decisionResult = await requestJson("/api/decisions", {
      method: "POST", cookie: account.cookie,
      body: {
        title: "Partner API freeze policy", topicKey: "partner-api-freeze", value: "One approved date",
        evidenceText: "The signed pilot note requires one confirmed partner API date."
      }
    });
    assert.equal(decisionResult.response.status, 201);
    const decisionId = decisionResult.json.decision.id;
    const commitmentKey = "partner-api-freeze";
    const firstText = "Signed partner note commits the API freeze to 18 December.";
    const secondText = "Engineering follow-up commits the same API freeze to 22 December.";

    const firstTask = await requestJson("/api/tasks", {
      method: "POST", cookie: account.cookie,
      body: {
        title: "Freeze partner API for review", dueAt: "2026-12-18", status: "planned",
        ownerPersonId: state.json.identity.personId, dependsOnDecisionId: decisionId,
        commitmentKey, evidenceText: firstText
      }
    });
    const secondTask = await requestJson("/api/tasks", {
      method: "POST", cookie: account.cookie,
      body: {
        title: "Freeze partner API for review", dueAt: "2026-12-22", status: "in_progress",
        ownerPersonId: state.json.identity.personId, dependsOnDecisionId: decisionId,
        commitmentKey, evidenceText: secondText
      }
    });
    assert.equal(firstTask.response.status, 201);
    assert.equal(secondTask.response.status, 201);

    const scan = await requestJson("/api/contradictions/scan", { method: "POST", body: {}, cookie: account.cookie });
    assert.equal(scan.response.status, 200);
    const conflict = scan.json.contradictions.find((item) => [item.properties?.recordAId, item.properties?.recordBId].includes(firstTask.json.task.id) && [item.properties?.recordAId, item.properties?.recordBId].includes(secondTask.json.task.id));
    assert.ok(conflict, `the same commitment with two due dates is identified as a structured contradiction; rules found: ${scan.json.contradictions.map((item) => item.properties?.rule).join(", ")}`);
    assert.equal(conflict.properties.rule, "same_commitment_different_due_date");
    assert.equal(conflict.properties.recordAType, "Task");
    assert.equal(conflict.properties.recordBType, "Task");
    assert.equal(conflict.properties.topicKey, commitmentKey);
    assert.match(conflict.properties.evidenceA + conflict.properties.evidenceB, /18 December|22 December/);

    const resolved = await requestJson(`/api/contradictions/${encodeURIComponent(conflict.id)}/resolve`, {
      method: "POST", cookie: account.cookie,
      body: { winningRecordId: firstTask.json.task.id, note: "Use the signed partner date of 18 December." }
    });
    assert.equal(resolved.response.status, 200);
    assert.equal(resolved.json.status, "resolved");
    const afterResolution = await requestJson("/api/state", { cookie: account.cookie });
    assert.equal(afterResolution.json.tasks.find((task) => task.id === firstTask.json.task.id).properties.status, "planned");
    assert.equal(afterResolution.json.tasks.find((task) => task.id === secondTask.json.task.id).properties.status, "cancelled");
    const savedConflict = afterResolution.json.contradictions.find((item) => item.id === conflict.id);
    assert.equal(savedConflict.properties.status, "resolved");

    const resolutionNotice = afterResolution.json.notifications.find((item) => item.properties?.kind === "resolution" && item.properties?.status === "pending");
    assert.ok(resolutionNotice, "the affected owner receives a resolution notice");
    const ack = await requestJson(`/api/notifications/${encodeURIComponent(resolutionNotice.id)}/ack`, {
      method: "POST", cookie: account.cookie
    });
    assert.equal(ack.response.status, 200);
    assert.equal(ack.json.status, "acknowledged");
    assert.equal(ack.json.alreadyAcknowledged, false);
    const repeatAck = await requestJson(`/api/notifications/${encodeURIComponent(resolutionNotice.id)}/ack`, {
      method: "POST", cookie: account.cookie
    });
    assert.equal(repeatAck.response.status, 200);
    assert.equal(repeatAck.json.status, "acknowledged");
    assert.equal(repeatAck.json.alreadyAcknowledged, true);
    assert.equal(repeatAck.json.acknowledgementId, ack.json.acknowledgementId);
    const ackGraph = await requestJson("/api/map", { cookie: account.cookie });
    assert.equal(ackGraph.json.nodes.filter((node) => node.labels?.includes("Acknowledgement")).length, 1, "retries return the original graph acknowledgement rather than creating duplicates");
    const afterAck = await requestJson("/api/state", { cookie: account.cookie });
    assert.equal(afterAck.json.notifications.find((item) => item.id === resolutionNotice.id).properties.status, "acknowledged");

    const nextTask = await requestJson("/api/tasks", {
      method: "POST", cookie: account.cookie,
      body: {
        title: "Freeze partner API after contract update", dueAt: "2026-12-20", status: "planned",
        ownerPersonId: state.json.identity.personId, dependsOnDecisionId: decisionId,
        commitmentKey, evidenceText: "The revised engineering note commits the follow-up freeze to 20 December."
      }
    });
    assert.equal(nextTask.response.status, 201);
    const rescanned = await requestJson("/api/contradictions/scan", { method: "POST", body: {}, cookie: account.cookie });
    const resolvedHistory = rescanned.json.contradictions.find((item) => item.id === conflict.id);
    const newConflict = rescanned.json.contradictions.find((item) =>
      item.properties?.rule === "same_commitment_different_due_date" &&
      [item.properties.recordAId, item.properties.recordBId].includes(firstTask.json.task.id) &&
      [item.properties.recordAId, item.properties.recordBId].includes(nextTask.json.task.id)
    );
    assert.equal(resolvedHistory.properties.status, "resolved", "a resolved conflict remains in history");
    assert.ok(newConflict, "a later conflicting commitment is a distinct candidate");
    assert.equal(newConflict.properties.status, "open");
    assert.notEqual(newConflict.id, conflict.id, "new conflicting state has its own lifecycle record");
  });

  test("clears a stale deadline contradiction and reopens it if the dates conflict again", async () => {
    const account = await requestJson("/api/auth/register", {
      method: "POST", body: { name: "Riley Lifecycle", password: "Lifecycle-Password-101" }
    });
    assert.equal(account.response.status, 201);
    const state = await requestJson("/api/state", { cookie: account.cookie });
    const decision = await requestJson("/api/decisions", {
      method: "POST", cookie: account.cookie,
      body: {
        title: "Support deadline policy", topicKey: "support-deadline", value: "Use the agreed date",
        evidenceText: "The support schedule must use the date confirmed by the team."
      }
    });
    assert.equal(decision.response.status, 201);
    const commitmentKey = "support-readiness-review";
    const makeTask = (title, dueAt, evidenceText) => requestJson("/api/tasks", {
      method: "POST", cookie: account.cookie,
      body: {
        title, dueAt, status: "planned", ownerPersonId: state.json.identity.personId,
        dependsOnDecisionId: decision.json.decision.id, commitmentKey, evidenceText
      }
    });
    const first = await makeTask("Complete support readiness review", "2026-12-18", "Support notes commit the review to 18 December.");
    const second = await makeTask("Complete support readiness review", "2026-12-22", "Engineering notes commit the same review to 22 December.");
    assert.equal(first.response.status, 201);
    assert.equal(second.response.status, 201);
    const pairFor = (contradictions) => contradictions.find((item) =>
      item.properties?.rule === "same_commitment_different_due_date" &&
      [item.properties.recordAId, item.properties.recordBId].includes(first.json.task.id) &&
      [item.properties.recordAId, item.properties.recordBId].includes(second.json.task.id)
    );

    const initialScan = await requestJson("/api/contradictions/scan", { method: "POST", body: {}, cookie: account.cookie });
    const original = pairFor(initialScan.json.contradictions);
    assert.ok(original);
    assert.equal(original.properties.status, "open");

    const alignDates = await requestJson(`/api/tasks/${encodeURIComponent(second.json.task.id)}`, {
      method: "PATCH", cookie: account.cookie,
      body: { dueAt: "2026-12-18", reason: "Both owners confirmed the 18 December date." }
    });
    assert.equal(alignDates.response.status, 200);
    const clearedScan = await requestJson("/api/contradictions/scan", { method: "POST", body: {}, cookie: account.cookie });
    const cleared = pairFor(clearedScan.json.contradictions);
    assert.equal(cleared.properties.status, "cleared", "the radar retires a candidate when its records stop conflicting");
    assert.ok(cleared.properties.clearedAt);

    const divergeDates = await requestJson(`/api/tasks/${encodeURIComponent(second.json.task.id)}`, {
      method: "PATCH", cookie: account.cookie,
      body: { dueAt: "2026-12-22", reason: "The partner moved the engineering commitment to 22 December." }
    });
    assert.equal(divergeDates.response.status, 200);
    const reopenedScan = await requestJson("/api/contradictions/scan", { method: "POST", body: {}, cookie: account.cookie });
    const reopened = pairFor(reopenedScan.json.contradictions);
    assert.equal(reopened.properties.status, "open", "a cleared candidate reopens when the same conflict returns");
    assert.equal(reopened.id, original.id, "the same records and conflicting values reuse their lifecycle record");
  });

  test("requires a ripple preview token before a decision change", async () => {
    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    assert.equal(demo.response.status, 200);
    const preview = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", proposedValue: "Passkey sign-in" }
    });
    assert.equal(preview.response.status, 200);
    assert.ok(preview.json.previewToken);

    const missing = await requestJson("/api/decision/change", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", value: "Passkey sign-in" }
    });
    assert.equal(missing.response.status, 400);
    const state = await requestJson("/api/state", { cookie: demo.cookie });
    assert.equal(state.json.decisions.find((decision) => decision.id === "decision-auth-v1").properties.value, "Email magic link");
  });

  test("consumes the ripple token when the proposed value was tampered with", async () => {
    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const preview = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", proposedValue: "Passkey sign-in" }
    });
    assert.equal(preview.response.status, 200);

    const tampered = await requestJson("/api/decision/change", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", value: "Password sign-in", previewToken: preview.json.previewToken }
    });
    assert.equal(tampered.response.status, 409);

    const replay = await requestJson("/api/decision/change", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", value: "Passkey sign-in", previewToken: preview.json.previewToken }
    });
    assert.equal(replay.response.status, 409);
  });

  test("rejects a preview when relevant graph paths changed before confirmation", async () => {
    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const preview = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", proposedValue: "Passkey sign-in" }
    });
    assert.equal(preview.response.status, 200);

    const task = await requestJson("/api/tasks", {
      method: "POST", cookie: demo.cookie,
      body: {
        title: "Recheck sign-in callback behavior", dueAt: "2026-12-19", status: "planned",
        ownerPersonId: "person-ari", dependsOnDecisionId: "decision-auth-v1",
        commitmentKey: "callback-sign-in-review",
        evidenceText: "A new review note requires checking the callback against the sign-in choice."
      }
    });
    assert.equal(task.response.status, 201);

    const stale = await requestJson("/api/decision/change", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", value: "Passkey sign-in", previewToken: preview.json.previewToken }
    });
    assert.equal(stale.response.status, 409);
    const unchanged = await requestJson("/api/state", { cookie: demo.cookie });
    assert.equal(unchanged.json.decisions.find((decision) => decision.id === "decision-auth-v1").properties.value, "Email magic link");
  });

  test("rejects replay of a successfully used ripple preview token", async () => {
    const demo = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const preview = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: demo.cookie,
      body: { decisionId: "decision-auth-v1", proposedValue: "Passkey sign-in" }
    });
    assert.equal(preview.response.status, 200);
    const body = { decisionId: "decision-auth-v1", value: "Passkey sign-in", previewToken: preview.json.previewToken };

    const first = await requestJson("/api/decision/change", { method: "POST", cookie: demo.cookie, body });
    assert.equal(first.response.status, 200);
    const replay = await requestJson("/api/decision/change", { method: "POST", cookie: demo.cookie, body });
    assert.equal(replay.response.status, 409);
  });

  test("does not allow a ripple preview token from another session or workspace", async () => {
    const owner = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const other = await requestJson("/api/demo/start", { method: "POST", body: {} });
    const preview = await requestJson("/api/decision/ripple", {
      method: "POST", cookie: owner.cookie,
      body: { decisionId: "decision-auth-v1", proposedValue: "Passkey sign-in" }
    });
    assert.equal(preview.response.status, 200);

    const crossSession = await requestJson("/api/decision/change", {
      method: "POST", cookie: other.cookie,
      body: { decisionId: "decision-auth-v1", value: "Passkey sign-in", previewToken: preview.json.previewToken }
    });
    assert.equal(crossSession.response.status, 403);

    const replay = await requestJson("/api/decision/change", {
      method: "POST", cookie: owner.cookie,
      body: { decisionId: "decision-auth-v1", value: "Passkey sign-in", previewToken: preview.json.previewToken }
    });
    assert.equal(replay.response.status, 409, "a token is consumed even when a different workspace presents it");
  });
});
