import { randomUUID } from "node:crypto";
import { CYPHER } from "./queries.mjs";
import { queryRows, transact } from "./relate.mjs";

const DEMO_ID = "helios-demo";

const SEED = `
CREATE
  (project:Project {id: 'project-helios', title: 'Project Helios', stage: 'Pilot launch', createdAt: '2026-12-01'}),
  (ari:Person {id: 'person-ari', name: 'Ari Chen', role: 'Product lead', initials: 'AC', color: '#e88862', userId: 'demo:person-ari'}),
  (priya:Person {id: 'person-priya', name: 'Priya Rao', role: 'Engineering', initials: 'PR', color: '#7289df', userId: 'demo:person-priya'}),
  (noah:Person {id: 'person-noah', name: 'Noah Lim', role: 'Design', initials: 'NL', color: '#ba8bdd', userId: 'demo:person-noah'}),
  (mei:Person {id: 'person-mei', name: 'Mei Tan', role: 'Quality', initials: 'MT', color: '#49a893', userId: 'demo:person-mei'}),
  (artKickoff:Artifact {id: 'artifact-kickoff', title: 'Pilot kickoff notes', kind: 'Meeting notes', date: '2026-12-02', quote: 'For the pilot, sign-in should feel instant. Email magic links are enough for the first 40 teams.', author: 'Ari Chen', certainty: 'confirmed'}),
  (artMobile:Artifact {id: 'artifact-mobile', title: 'Mobile implementation plan', kind: 'Engineering plan', date: '2026-12-03', quote: 'The callback screen assumes the email magic-link flow and stores a short-lived return token.', author: 'Priya Rao', certainty: 'confirmed'}),
  (artAssumption:Artifact {id: 'artifact-assumption', title: 'Architecture review', kind: 'Architecture note', date: '2026-12-03', quote: 'We are assuming invite links can reuse the same token contract as sign-in until the pilot review.', author: 'Priya Rao', certainty: 'confirmed'}),
  (artScopeA:Artifact {id: 'artifact-scope-a', title: 'Release planning notes', kind: 'Planning note', date: '2026-12-04', quote: 'Freeze the pilot API surface by Friday at 16:00 so QA can test against one contract.', author: 'Mei Tan', certainty: 'confirmed'}),
  (artScopeB:Artifact {id: 'artifact-scope-b', title: 'Team follow-up', kind: 'Chat excerpt', date: '2026-12-04', quote: 'Keep the pilot endpoints open through Monday; the partner review will still change the contract.', author: 'Noah Lim', certainty: 'confirmed'}),
  (dAuth:Decision {id: 'decision-auth-v1', chainId: 'decision-auth', title: 'Authentication for the pilot', topicKey: 'auth-mode', value: 'Email magic link', current: true, version: 1, status: 'approved', updatedAt: '2026-12-04T10:30:00Z', proposedBy: 'Ari Chen', quote: 'Email magic links are enough for the first 40 teams.'}),
  (dScopeA:Decision {id: 'decision-scope-a', chainId: 'decision-scope-a', title: 'Pilot API freeze', topicKey: 'api-freeze', value: 'Freeze Friday at 16:00', current: true, version: 1, status: 'approved', updatedAt: '2026-12-04T11:00:00Z', proposedBy: 'Mei Tan', quote: 'Freeze the pilot API surface by Friday at 16:00 so QA can test against one contract.'}),
  (dScopeB:Decision {id: 'decision-scope-b', chainId: 'decision-scope-b', title: 'Pilot API freeze', topicKey: 'api-freeze', value: 'Keep endpoints open through Monday', current: true, version: 1, status: 'proposed', updatedAt: '2026-12-04T11:15:00Z', proposedBy: 'Noah Lim', quote: 'Keep the pilot endpoints open through Monday; the partner review will still change the contract.'}),
  (dInvite:Decision {id: 'decision-invite-token', chainId: 'decision-invite-token', title: 'Invite token contract', topicKey: 'invite-token', value: 'Reuse the sign-in token', current: true, version: 1, status: 'proposed', updatedAt: '2026-12-04T12:00:00Z', proposedBy: 'Priya Rao', quote: 'Invite links can reuse the same token contract as sign-in until the pilot review.'}),
  (aInvite:Assumption {id: 'assumption-invite-token', title: 'Invite links reuse sign-in tokens', value: 'Email magic link', topicKey: 'invite-token-mode', status: 'active', certainty: 'inferred', confidence: 0.84, quote: 'The architecture note treats sign-in and invitations as the same token flow.'}),
  (dCallback:Decision {id: 'decision-callback-contract', chainId: 'decision-callback-contract', title: 'Mobile callback contract', topicKey: 'callback-contract', value: 'Magic-link return token', current: true, version: 1, status: 'approved', updatedAt: '2026-12-04T12:30:00Z', proposedBy: 'Priya Rao', quote: 'The callback screen assumes the email magic-link flow and stores a short-lived return token.'}),
  (tCallback:Task {id: 'task-callback-screen', title: 'Build the mobile callback screen', dueAt: '2026-12-09', status: 'in_progress', owner: 'Priya Rao', commitmentKey: 'callback-screen'}),
  (tInvite:Task {id: 'task-invite-flow', title: 'Connect the invitation flow', dueAt: '2026-12-10', status: 'planned', owner: 'Ari Chen', commitmentKey: 'invite-flow'}),
  (tMobile:Task {id: 'task-mobile-build', title: 'Ship the mobile pilot build', dueAt: '2026-12-11', status: 'planned', owner: 'Priya Rao', commitmentKey: 'mobile-build'}),
  (tQA:Task {id: 'task-qa-freeze', title: 'Start partner QA against the frozen contract', dueAt: '2026-12-12', status: 'blocked', owner: 'Mei Tan', commitmentKey: 'qa-freeze'}),
  (tCopy:Task {id: 'task-signin-copy', title: 'Finalize sign-in empty-state copy', dueAt: '2026-12-08', status: 'done', owner: 'Noah Lim', commitmentKey: 'signin-copy'}),
  (tFreezeMei:Task {id: 'task-api-freeze-mei', title: 'Freeze the pilot API surface for QA', dueAt: '2026-12-11', status: 'in_progress', owner: 'Mei Tan', commitmentKey: 'pilot-api-freeze'}),
  (tFreezeNoah:Task {id: 'task-api-freeze-noah', title: 'Keep pilot endpoints open for partner review', dueAt: '2026-12-14', status: 'planned', owner: 'Noah Lim', commitmentKey: 'pilot-api-freeze'}),
  (ari)-[:BELONGS_TO]->(project),
  (priya)-[:BELONGS_TO]->(project),
  (noah)-[:BELONGS_TO]->(project),
  (mei)-[:BELONGS_TO]->(project),
  (ari)-[:PROPOSED {certainty: 'confirmed', evidenceId: 'artifact-kickoff'}]->(dAuth),
  (priya)-[:PROPOSED {certainty: 'confirmed', evidenceId: 'artifact-assumption'}]->(dInvite),
  (mei)-[:PROPOSED {certainty: 'confirmed', evidenceId: 'artifact-scope-a'}]->(dScopeA),
  (noah)-[:PROPOSED {certainty: 'confirmed', evidenceId: 'artifact-scope-b'}]->(dScopeB),
  (artKickoff)-[:EVIDENCES {certainty: 'confirmed'}]->(dAuth),
  (artMobile)-[:EVIDENCES {certainty: 'confirmed'}]->(dCallback),
  (artAssumption)-[:EVIDENCES {certainty: 'confirmed'}]->(aInvite),
  (artScopeA)-[:EVIDENCES {certainty: 'confirmed'}]->(dScopeA),
  (artScopeB)-[:EVIDENCES {certainty: 'confirmed'}]->(dScopeB),
  (artScopeA)-[:EVIDENCES {certainty: 'confirmed'}]->(tFreezeMei),
  (artScopeB)-[:EVIDENCES {certainty: 'confirmed'}]->(tFreezeNoah),
  (aInvite)-[:DEPENDS_ON {certainty: 'inferred', confidence: 0.84, expectedValue: 'Email magic link', evidenceId: 'artifact-assumption'}]->(dAuth),
  (dInvite)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: 'Email magic link', evidenceId: 'artifact-assumption'}]->(aInvite),
  (dCallback)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: 'Email magic link', evidenceId: 'artifact-mobile'}]->(dAuth),
  (tCallback)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: 'Email magic link', evidenceId: 'artifact-mobile'}]->(dAuth),
  (tInvite)-[:ASSUMES {certainty: 'inferred', confidence: 0.84, evidenceId: 'artifact-assumption'}]->(aInvite),
  (tMobile)-[:DEPENDS_ON {certainty: 'confirmed', evidenceId: 'artifact-mobile'}]->(dCallback),
  (tQA)-[:DEPENDS_ON {certainty: 'confirmed', evidenceId: 'artifact-scope-a'}]->(tMobile),
  (tCopy)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: 'Email magic link', evidenceId: 'artifact-kickoff'}]->(dAuth),
  (tFreezeMei)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: 'Freeze Friday at 16:00', evidenceId: 'artifact-scope-a'}]->(dScopeA),
  (tFreezeNoah)-[:DEPENDS_ON {certainty: 'confirmed', expectedValue: 'Keep endpoints open through Monday', evidenceId: 'artifact-scope-b'}]->(dScopeB),
  (ari)-[:OWNS]->(tInvite),
  (priya)-[:OWNS]->(tCallback),
  (priya)-[:OWNS]->(tMobile),
  (mei)-[:OWNS]->(tQA),
  (noah)-[:OWNS]->(tCopy),
  (mei)-[:OWNS]->(tFreezeMei),
  (noah)-[:OWNS]->(tFreezeNoah)
`;

export function ensureDemoSeed(graph) {
  const existing = queryRows(graph, "MATCH (p:Project {id: 'project-helios'}) RETURN p");
  if (existing.length) return { seeded: false, workspaceId: DEMO_ID };
  transact(graph, (connection) => {
    connection.query(SEED);
  });
  return { seeded: true, workspaceId: DEMO_ID };
}

export function ensureWorkspaceSeed(graph, { workspaceId, name, ownerId, ownerName, personId = ownerId }) {
  const id = `project-${workspaceId}`;
  const existing = queryRows(graph, "MATCH (p:Project {id: $id}) RETURN p", { id });
  if (existing.length) return;
  const now = new Date().toISOString();
  transact(graph, (connection) => {
    connection.query(
      "CREATE (p:Project {id: $id, title: $title, stage: 'Getting started', createdAt: $createdAt}), (u:Person {id: $personId, userId: $ownerId, name: $ownerName, role: 'Workspace owner', initials: $initials, color: '#7289df'}), (u)-[:BELONGS_TO]->(p)",
      { id, title: name, createdAt: now, ownerId, personId, ownerName, initials: ownerName.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase() }
    );
  });
}

export { DEMO_ID, SEED };
