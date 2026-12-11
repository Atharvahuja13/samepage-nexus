# SamePage Nexus
Change one decision. See the work it can move.

## Use case
Project decisions affect assumptions, tasks, owners, commitments, and evidence. When a decision changes, SamePage Nexus uses their recorded relationships to show downstream work and supporting evidence, then helps a team compare alternatives, review structured conflicts, and track acknowledgements.

The graph contains user-entered project records. Contradictions are inferred from structured decision values and task commitments; the app does not extract instructions from arbitrary documents or conversations. Relationships are labeled confirmed, inferred, or unknown; missing certainty metadata stays unknown and prompts review.

Notifications are recipient-scoped in-app records for people using the same local installation. The service binds to loopback: there is no cross-device synchronization, email, or push delivery in this version.

Each new decision-change notice saves the recipient's affected task, the exact decision version, and its Relate dependency path with per-edge source quotes where recorded. The notice and new decision are committed together. Acknowledgement records who reviewed that specific version; it does not approve the decision or complete the task. When a new version supersedes it, the old proof and any receipt remain visible as history and cannot satisfy the new review. Pre-existing notices without saved version evidence are historical only.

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

## Browser review lab

The review lab runs genuine Relate WebAssembly 1.6.0 in the browser without an account, API key, or hosted service. For offline review, open the built HTML file in a current Chrome or Edge browser. There is nothing to install on the viewer’s computer. It uses the [public Nov 13 contest rule update](https://relate.devpost.com/rules) as its source and an explicitly illustrative team scenario. It does not run the full private workspace app, authenticate demo roles, or retain data when the tab closes.

```sh
npm ci
npm run build:portable-demo
# Open dist/SamePage Nexus - Offline Review Lab.html directly.
```

Trace the required topic, compare two-hop rework with missing evidence and connected-but-unchanged work, apply the revision, try the stale acknowledgement, and use Maya’s current owner action. **Save proof JSON** exports the source, graph paths, comparison and acknowledgement receipts. The exact Cypher is visible. In a fresh tab, use **Replay a saved proof** to rerun each recorded operation against a separate Relate database and detect differing paths, reviews, or receipts. It does not modify the active tab’s data or authenticate real participants. The comparative results for this one authored fixture are explicit: reachability over-flags two tasks and exact phrase search misses the indirect impact. These are not held-out evaluation results. The normal native app keeps its own persistent graph and authorization model.

Run `node --test test/browser-demo-graph.test.mjs` to verify the same compiled WASM engine, including the non-mutating preview, independent expected labels, wrong-recipient refusal and exact revision receipt. The unpacked demo also works with `npm run build:browser-demo` and `python3 -m http.server 4188 --bind 127.0.0.1 --directory dist/nexus-demo`.

For the optional end-to-end smoke test, install Playwright’s headless Chromium with `npx playwright-core install chromium --only-shell`, then run `npm run verify:browser-demo`. To use an existing Chromium installation instead, set `CHROMIUM_PATH` to its executable. Run `npm run verify:portable-demo` to test the same workflow directly from disk. Both smoke tests check 1280px and 390px, replay in a fresh browser context, reject an altered receipt, and assert no external network requests.

### Real-project replay: NumPy 2.0

Use **“Or replay a real project”** in the browser lab. First trace the March 31, 2024 snapshot. Relate runs a variable-length traversal over five packages and six dependency constraints assembled from the NumPy release-candidate announcement and tagged project metadata. Each returned edge links to its dated source. The four selected downstream releases directly cap NumPy; the graph also exposes the documented paths through SciPy and pandas. These paths show extra dependencies to check, not proof that one package caused another package's migration.

**Reveal later releases** compares the finished trace with separate later maintainer records for [SciPy](https://scipy.org/news/#2024), [pandas](https://pandas.pydata.org/pandas-docs/version/2.2/whatsnew/v2.2.2.html), [scikit-learn](https://scikit-learn.org/1.4/whats_new/v1.4.html#version-1-4-2), and [Streamlit](https://docs.streamlit.io/develop/quick-reference/release-notes/2024#version-1370). Those records do not enter the traversal. This is a retrospective, deliberately selected set of public examples, not a random or blind benchmark, an actual package installation test, or a claim that maintainers used Nexus. It uses declared package constraints; it is not a full Python dependency resolver.

Run `node --test test/public-case.test.mjs` for the dated inputs, two indirect routes, an evidence-removal case, and rejection of future-dated input. The browser and offline tests also exercise the visible two-step replay, with all external requests blocked.

### Verify the local team workflow

Create a private workspace in one browser context. Under **Add a teammate**, copy the single-use code. In a second browser profile on the same computer, open the same loopback URL and enter the code under **Joining a teammate’s workspace?**. Create a decision and assign a dependent task to the teammate. After a revision is saved, the task owner can review the version-bound evidence and acknowledge. **Decision history → Refresh reviews** displays exact per-version review status in the first browser. Old receipts stay attached to the old version. The original evidence and acknowledgement action remain on the recipient’s notice.

Run `node scripts/verify-native-collaboration.mjs` after installing Playwright’s Chromium. The smoke test uses two independent local accounts on an isolated test store and does not reach the internet. It is not a production deployment or a field trial.

### Controlled package import trial

The offline lab can also compare its graph predictions with actual imports of 16 pinned public packages under NumPy 1.26.4 and 2.0.0. The evidence-prioritized graph caught 11 of 12 failing imports; broad reachability caught 12 of 12. Both flagged one package that still imported. This test makes the miss and dependency path visible rather than reporting only a favorable comparison. See [the wheel trial and exact reproduction steps](benchmark/numpy/README.md).

### Retest an independent case offline

Use **Bring your own change** to load local fixture data (the example downloads in `nexus-retest/v1` format). Include up to 30 records and 65 directed `from` → `to` links; each link says why the first record depends on the second. The graph traces at most five steps. Save the blank `nexus-results/v1` checklist and have a separate reviewer add a `pass`, `fail` or `unknown` for each in-scope item, including evidence for any pass or fail. Importing it checks the kind, IDs, evidence and case fingerprint without uploading it. It refuses a checklist from a different revision, preserves missing outcomes as unknown and never claims that records outside the known graph are safe. The checksum does not certify an assessor. This supports an independent trial but does not claim one was run.

### Feature-scoped retesting: HTTPX 0.28.0

In the offline lab, open **Same dependency. Different failure.** Two workflows can depend on HTTPX while only one uses a removed argument. The same reusable case importer traces all linked workflows, but moves those whose documented call paths end in an affected feature to the top of the list. The remaining workflows are still checks, not passes.

The paired replay of ten selected checks found six failures. The priorities caught all six without flagging a passing check; reachability also caught six but flagged four passing checks, and prior warnings alone missed two. The case file exports without results so it can be checked separately. See the [pinned workflow trial and reproduction instructions](benchmark/httpx/README.md) for inputs, controls and limits.

To author a scoped case, change the case format to `nexus-retest/v2`, name the changed features in `changedFeatures`, and put a matching `feature` on any referenced edge going **into** the change target that uses that feature. List distinct IDs and give a source for each edge. An identical name elsewhere along a chain does not count. Unmatched, linked work stays on the checklist; missing observations and paths are never treated as passes. Both formats use the same `nexus-results/v1` checklist, bound to the exact file contents as normalized by Nexus.

### Generate a scoped retest case from Python smoke tests

The **Use the calls your tests actually make** demo imports cases generated by a reusable local recorder. It observes old-version calls, compares inspected API signatures from pinned old/new environments, and emits a normal `nexus-retest/v2` case. A parameter name that disappeared from a watched signature routes the observed workflows to the front of the checklist. Review any unobserved path separately. See the [capture and reproduction guide](benchmark/observed-trials.md) for the two real package upgrade replays and how to use your own trusted tests.

## Hosted review lab

Vercel serves only the browser review lab and a read-only cloud-sample route.
Relate runs in the browser. The original SamePage project, its auth, and its
tables are not used by the public application. Private Nexus workspaces
remain local and are never sent to Vercel or Supabase.

The **Load the cloud sample** button reads one fictional retest case from
the separate `public.nexus_demo_cases` table. Its migration grants the
Supabase anonymous role read-only access to the one listed example and no
write access. Set `NEXUS_SUPABASE_URL` and `NEXUS_SUPABASE_PUBLISHABLE_KEY`
in the Nexus Vercel project. Never use a service-role or secret key. The
built-in example and all offline features work without these settings.
