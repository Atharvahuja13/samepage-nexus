# SamePage Nexus
Change one decision. See the work it can move.

## Use case
Project decisions affect assumptions, tasks, owners, commitments, and evidence. When a decision changes, SamePage Nexus uses their recorded relationships to show downstream work and supporting evidence, then helps a team compare alternatives, review structured conflicts, and track acknowledgements.

The graph contains user-entered project records. Contradictions are inferred from structured decision values and task commitments; the app does not extract instructions from arbitrary documents or conversations. Relationships are labeled confirmed, inferred, or unknown; missing certainty metadata stays unknown and prompts review.

Notifications are recipient-scoped in-app records for people using the same local installation. The service binds to loopback: there is no cross-device synchronization, email, or push delivery in this version.

## How it uses Relate
- **Mode:** Single-file persistent Relate stores (`.rl`) for the sample and each local workspace.
- **Why this mode:** Relate runs embedded in the application, so graph operations work locally after installation, without a graph server or runtime API key. Judges can inspect the included sample store.
- **What the graph models:** Projects, people, decisions, tasks, assumptions, evidence artifacts, approvals, contradiction records, scenario branches, notifications, and acknowledgements.

A dependent task points to its prerequisite decision with `(Task)-[:DEPENDS_ON]->(Decision)`. Impact analysis traverses incoming dependency relationships from the changed decision to discover downstream records through up to five hops. Relate executes the traversal; the app presents returned paths, evidence, and confirmed, inferred, or unknown links. A connected record is not automatically labeled rework: rework requires a stored expectation that conflicts with the proposed value.

The graph question interface runs bounded deterministic queries for conflict scans, exact task-owner lookups, and named-decision ripple questions. It is not an LLM and abstains on unsupported or ambiguous questions. Scenario branches are graph records compared through Relate traversals; they are not native Relate snapshots.

**Development and reuse disclosure:** This project carries forward SamePage’s name and product concept; it contains no source files copied from the original SamePage repository. OpenAI Codex assisted with architecture, implementation, testing, and documentation; Gemini provided architecture input. The application makes no AI model calls. Its direct graph dependency is `@relate/relate` 1.5.0.

## Setup and run
Prerequisite: Node.js 20 or later. The first install downloads the pinned npm dependencies; after installation, core graph features run offline.

```sh
npm ci
npm run demo
```

Open the printed `http://127.0.0.1:4173` address and select **Open sample workspace**. The synthetic sample needs no account, API key, or external service.

For a private local workspace, run `npm start` and create an account in the app. The service listens on loopback. Run the reproducible checks with:

```sh
npm run build
npm run typecheck
npm run verify:relate
npm test
npm run benchmark
```

## Where the data lives
The inspectable synthetic Relate store is `data/workspaces/helios-demo.rl`. Demo sessions and private workspaces create their own persistent `.rl` files locally; account and session files are excluded from the repository.
