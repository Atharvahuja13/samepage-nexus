# Architecture decisions

This log records how the requested Gemini proposal was adapted to the actual Relate SDK and to the implementation in this repository. It distinguishes graph work done by Relate from application rules and UI work. The SDK is pinned to `@relate/relate` 1.5.0.

## Eight proposal items

| # | Proposal | Decision and implementation |
| --- | --- | --- |
| 1 | Zero-JS-traversal Cypher | **Adapted and implemented.** Relate runs the variable-length Cypher path query for incoming dependency paths. JavaScript then formats result records, deduplicates targets, and classifies evidence. The graph traversal itself is not hand-coded as an adjacency walk. |
| 2 | Inspectable graph/Cypher drawer | **Implemented.** The inspector shows the active Relate store path, graph counts, last query, and why downstream traversal uses incoming edges. This lets a judge inspect the real query and graph returned by the app. |
| 3 | Instant no-login demo with persistent seeded Relate store | **Adapted.** The repository includes the 36 KB synthetic `data/workspaces/helios-demo.rl` store generated with `@relate/relate` 1.5.0 for direct inspection. `npm run demo` ensures the canonical store exists and can recreate it from the checked-in seed definition. A no-login session receives its own persistent `.rl` file, seeded from that same definition, so session edits stay isolated. This is a real Relate store, not a claim about a portable native snapshot format. |
| 4 | Canonical schema | **Implemented as an application schema contract.** `src/graph/schema.mjs` lists node labels, relationship types, and dependency direction. It is used as a shared vocabulary and documentation; this is not a claim that Relate enforces database constraints for these types. |
| 5 | Four integrated engines | **Implemented as four graph-backed services.** `service.mjs` provides decision ripple, structured contradiction detection and resolution, alternate-scenario comparison, and bounded graph-rule Q&A. Contradiction checks cover active decisions with matching `topicKey` and different values, plus active tasks with matching explicit `commitmentKey`, different due dates, and linked evidence. The UI connects these engines with decision history, evidence, notifications, and acknowledgement. |
| 6 | Portable `.relate` capsule export/import/diff | **Adapted; native capsule and diff are not implemented.** The app provides a versioned `.nexus-graph.json` interchange format and imports validated nodes and relationships into a new local workspace. It does not rely on an assumed Relate snapshot/export operator and does not compute graph-pack diffs. |
| 7 | `verify:relate` judge audit | **Implemented.** `npm run verify:relate` checks the installed pinned SDK version and `Database.open`, commits parameterized graph data to a temporary `.rl` store, and asserts a reverse two-hop dependency path. It tests actual Relate execution rather than a mocked graph API. |
| 8 | Flat-text versus graph comparison hook | **Not implemented.** The app does not include a separate flat-text baseline or claim measured superiority over one. The benchmark measures only stated graph rules on generated graph fixtures. |

## Relate integration

The implementation uses the embedded Node SDK:

1. `Database.open(path)` opens a persistent store for a workspace.
2. `database.connect()` supplies the connection used by application services.
3. `connection.query(cypher, parameters)` executes the graph queries.
4. `begin()`, `commit()`, and `rollback()` wrap multi-query writes.

These are the SDK methods exercised by the source and the verification script. Cypher is parameterized for values. The app uses the paths and results returned by Relate directly in ripple, evidence, history, contradiction, branch, notification, and graph-map features.

The checked-in canonical `.rl` file is a synthetic inspection artifact produced with the pinned Relate SDK. `npm run demo` retains the canonical seed definition as a reproducible regeneration path. The project does **not** assume that the SDK supports portable native snapshot operations, a native export/import capsule, or a store-diff API. Graph transfer is explicitly implemented as an application-level JSON format. Its importer validates known labels and relationship types, and limits the record count before writing to a new store. The JSON graph pack should not be described as a native Relate backup or universally portable database format.

## Decision approval and version history

Creating a decision through the app records it as `proposed` with its rationale/evidence. The current proposal UI exposes **Approve proposal** only for a current proposed decision. `POST /api/decisions/:id/approve` checks that status and workspace membership, then records `approvedBy`, `approvedByUserId`, and `approvedAt` on the decision and creates a confirmed `(Person)-[:APPROVED]->(Decision)` edge with the approval timestamp. The route rejects an already approved or superseded proposal rather than silently recording another approval.

Changing an existing decision creates a new current version with `status: approved`, actor and approval metadata, a linked rationale artifact, and an `APPROVED` edge from the acting workspace member. The prior version becomes non-current and `superseded`, linked by `SUPERSEDED_BY`; incoming dependency edges are copied to the new current version. This change flow records the actor as approver as part of the version change rather than requiring a second approval click. The UI displays approval attribution and time in decision history.

## Dependency direction and ripple

An edge points from the dependent record toward the prerequisite. For example:

```text
Task ──DEPENDS_ON──▶ Decision
```

The app changes a Decision and asks Relate for its incoming dependants, including up to five hops of `DEPENDS_ON` and `ASSUMES`. The stored direction is not reversed or rewritten to make the traversal look natural in a UI. Returned paths preserve source and target IDs, relationship type, certainty, confidence, expected value, and evidence reference.

An impact is classified as **rework** when its first dependency edge records an expected value that differs from the proposed value; **verify** when the path contains an inferred relationship; otherwise **review**. These are explicit application rules, not probabilistic model outputs.

## Evidence status

Each traversed relationship may include a `certainty`, `confidence`, `expectedValue`, and `evidenceId`. Results keep the confirmed/inferred distinction and link referenced `Artifact` records. Contradiction detection applies deterministic rules to structured records: active decisions with equal `topicKey` and different values, or active tasks with equal `commitmentKey`, different due dates, and evidence artifacts on both tasks. It stores the supporting quotes and marks each candidate as inferred because matching structured records is a signal for human review, not proof that the team intended a contradiction. It does not extract commitments from arbitrary documents, chat, or email.

Decision and task authoring require a user-entered evidence note, which is stored as a linked `Artifact`. Tasks also record their owner, due date, status, prerequisite decision, and shared commitment key. If the key is omitted, the normalized task title becomes its key; reliable deadline comparisons therefore require the author to use the same key for tasks representing the same commitment.

## Contradiction lifecycle

The generated contradiction records use `open`, `cleared`, and `resolved` statuses. The radar persists rule-based candidates and evidence links in Relate. Candidate IDs are stable for the same record pair and conflict signature: decision conflicts include the paired decision IDs, values, and normalized topic key; deadline conflicts include the paired task IDs, dates, and commitment key. A changed value or date therefore identifies a different candidate and preserves the old candidate as history.

On a later scan, an `open` generated candidate is marked `cleared` with a timestamp and reason when its active records no longer satisfy the rule. If the exact candidate returns, it reopens with the same ID and a `reopenedAt` timestamp. A human resolution remains `resolved` in graph history; a later scan does not overwrite it. Candidate generation still checks structured active decisions/tasks and does not infer conflict from arbitrary source text.

## Grounded graph Q&A

Q&A is a deterministic intent router over three supported graph actions, not general natural-language answering:

- **Workspace conflict scan:** conflict language (for example, “Which deadlines contradict each other?”) runs the structured contradiction scan and returns open candidates with their record IDs, rule, and stored evidence. It does not search arbitrary text.
- **Task owner lookup:** an owner question must identify one task by its exact full title (case and accent normalized). Nexus then queries `(Person)-[:OWNS]->(Task)` and reports the recorded owner as confirmed. An unmatched or duplicate title, or a task with no `OWNS` relationship, abstains rather than guessing.
- **Decision ripple:** a downstream or change question must identify exactly one current decision by its full title or topic key. A proposed change must also state the replacement value, such as `switch ... to passkey sign-in`. Ambiguous or unmatched decision names abstain; Nexus never substitutes a default decision.

Abstentions return no impacts or evidence from an unrelated query, include supported-question suggestions, and do not run a ripple traversal. After dependencies are installed, these checks use local Relate data; there is no LLM or network-backed Q&A service. The UI identifies the feature as graph rules, renders suggestions on abstention, and exposes the query for answered requests.

## Branch isolation

The simulator stores a `Scenario` and a separate candidate `Decision` with a `simulation` status. It copies incoming dependency edges to that branch and runs the same Relate ripple on both the base decision and candidate. This leaves the base decision's value and current flag unchanged. It is an isolated decision branch within the same workspace graph, not a separate database file or a native Relate snapshot.

## Offline and workspace boundary

After dependencies are installed, the graph service and browser app run on loopback with no external runtime service or API key. A workspace ID selects one local `.rl` store; session authorization checks the locally registered workspace list before opening it. Account data is local, password hashes use scrypt, and cookies are `HttpOnly`/`SameSite=Strict`. This is a local, single-device design, not cloud synchronization or a hardened multi-tenant deployment. Core graph operations, traversal, conflict checks, scenario comparison, and graph-rule Q&A have no online service dependency after `npm ci`.

## Reproducible graph checks

`npm run verify:relate` checks the installed SDK version against the pinned package, opens a temporary `.rl` store, commits parameterized records, and asserts an actual reverse two-hop traversal. The current functional suite contains 18 tests, including proposal approval metadata/relationship history and contradiction clear/reopen behavior. The benchmark runner defines 40 synthetic scenarios: 30 ripple cases across five topologies and 10 contradiction cases. These exercise named rules and controls; they are reproducibility checks, not broad performance claims. Run `npm test`, `npm run verify:relate`, and `npm run benchmark` in the target environment to see its own results.

