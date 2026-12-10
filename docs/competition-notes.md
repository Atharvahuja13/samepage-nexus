# Competition notes

## Official judging criteria

The [official hackathon rules](https://relate.devpost.com/rules) say a project must be new and original, make meaningful use of Relate, and have a public GitHub repository with the required `relate` topic. The [contest overview](https://relate.devpost.com/) also asks for a working, inspectable persistent Relate store, judge-ready setup instructions, and a 1–2 minute video or working demo. It lists these point values:

| Criterion | Points | What Nexus needs to show |
| --- | ---: | --- |
| Relate and connected context | 30 | Real embedded Relate calls, inspectable Cypher, a persistent workspace store, and a visible multi-hop dependency path. |
| Functionality and completeness | 25 | A complete workflow from proposing and explicitly approving a decision, to previewing a change, recording a new approved version, reviewing consequences, resolving a conflict, and acknowledging a notice. |
| Usefulness | 20 | A familiar team problem with understandable consequences for real work and owners. |
| Documentation and reproducibility | 15 | No-login sample path, pinned direct SDK version, setup instructions, benchmark, and honest capability limits. |
| Creativity | 10 | Treat the project plan as a connected decision system and compare a real branch against the baseline. |

These are the official rubric weights, not a prediction of placement. The first prize listed in the rules is the Mac Studio M5 Max; eligibility still applies.

## Competing approaches and what they teach us

This is a review of public submission descriptions, not an independent audit of their source code or measurements. The overlap is useful to treat as a product-design constraint: an idea or feature described by another entry is not, by itself, a defensible differentiator.

| Project | Publicly described strength | Implication for SamePage Nexus |
| --- | --- | --- |
| [Oculet](https://devpost.com/software/oculet) | The closest overlap: its README describes multi-hop graph impact, path evidence, isolated futures, eight conflict classes, exact approvals rechecked against current state, a persistent store, and a no-login browser Relate WASM demo. It also reports MCP and provider integrations. | Nexus cannot claim graph impact, evidence, branches, or stale-safe approval as unique. The narrow angle is an owner-specific in-app review of a changed decision, task/deadline, path, and evidence, followed by an explicit acknowledgement. That loop is local to one installation; it does not provide cross-device collaboration. Entrant implementation and integration claims were not independently rerun. |
| [Field Change Impact](https://devpost.com/software/field-change-impact) | Describes an in-memory Relate graph from upstream fields to downstream models, tasks, and reports, with direct and indirect paths and circular/unrelated-route controls. | Blast-radius traversal is a crowded idea. Nexus needs to show the whole team decision lifecycle—versioning, evidence, ownership, conflict resolution, and review—rather than only list affected records. The submission reports ten passing assertions; that result has not been independently rerun. |
| [CiteGraph](https://devpost.com/software/citegraph-local-first-research-citation-graph) | Describes a no-server browser app using Relate WASM and OPFS, six-hop claim contradiction checks, exact paper/page/quote evidence, document ingestion, and a live Cypher console. | This is a different research use case, but it sets a higher bar for instant exploration and source-level evidence. Nexus should make its own persistent local graph and evidence paths equally visible, while being explicit that it accepts structured records rather than extracting arbitrary documents. |
| [Deadline Trace](https://devpost.com/software/deadline-trace-evidence-behind-every-deadline) | Publicly describes embedded Relate, evidence paths to quoted source lines, a 3D graph, and a review timeline for deadline conflicts. Its browser preview is described as an exported snapshot. | Evidence-linked deadline review is also occupied. Nexus should distinguish itself with a complete decision-change workflow that connects impacts to owners, versions, resolution, and acknowledgement, while disclosing its structured-input boundary. |
| [EvidenceGraph](https://devpost.com/software/evidencegraph-agent-spend-review-on-relate) | Publicly describes deterministic graph-backed evidence checks, a hash-chained decision audit, and a browser Relate WASM demo. | This is a different use case, but raises the bar for showing that policy results come from graph data and remain auditable. Nexus should expose the actual query and evidence behind each result rather than call its bounded rules general AI. |
| [Vine Context](https://www.npmjs.com/package/vine-context) | Public documentation describes offline-first, multi-device shared context with per-member Relate stores and change-log replication. | Offline operation is not a differentiator by itself. Nexus is narrower: a single-device decision workspace. Its weakness is lack of synchronization and shared live collaboration; its strength must come from a directly inspectable impact and resolution workflow. |

These comparisons point to two risks Nexus must manage. First, a feature checklist will not distinguish it from submissions already describing impact analysis and branch simulation. Second, a local-only architecture gives up cross-device collaboration. The credible response is a short, reproducible demonstration of real graph traversal and evidence, with clear language about what still requires a human to enter or decide.

The useful contrast is not “Nexus has more AI.” It makes no model call. Its value is deterministic, inspectable consequences grounded in a typed local graph. An evaluator should be able to change one decision, see a multi-hop path with evidence, inspect the Relate query, and understand which links are inferred. The owner review and acknowledgement is an in-app workflow on the same local installation, not live multi-device collaboration or external delivery.

## Differentiation to demonstrate, not merely claim

- Use the seeded Project Helios graph to show the actual multi-hop consequence from the authentication decision through assumptions and dependent work; the query is capped at five hops.
- Show the actual Cypher and `.rl` store path in the inspector.
- Change the value and reason, then verify that Nexus creates a new version and notifies the affected work owner.
- Show the proposal **Approve proposal** action and its actor/time history. The API records `approvedBy` and `approvedAt` plus a confirmed `Person-[:APPROVED]->Decision` edge; a changed decision version records the acting member's approval as part of that change.
- Compare a scenario branch using actual baseline and candidate traversal without mutating the base decision.
- Show that one-way outgoing `DEPENDS_ON` controls are excluded in the benchmark, proving direction is handled deliberately.
- Show a task deadline conflict using the same explicit commitment key, both linked evidence quotes, and a human-selected resolution. Explain that the detector does not extract commitments from arbitrary documents.
- If time allows, demonstrate the lifecycle: a stale open candidate becomes cleared when its rule stops matching, and the same exact candidate can reopen if it returns. Resolved candidates stay in history; changed values or dates produce a distinct conflict ID.
- Describe the current 23-test suite and 40-case benchmark by their cases and controls, not by a performance leaderboard. Do not imply that synthetic cases prove general performance or superiority over another submission.

## Reproducibility and remaining work

The app pins `@relate/relate` 1.5.0, ships the synthetic canonical `helios-demo.rl` inspection store, and has a seed-based regeneration path. `npm ci`, `npm run build`, `npm run typecheck`, `npm run verify:relate`, `npm test`, and `npm run benchmark` are the documented local checks. The functional suite contains 23 tests, and the benchmark has 40 deterministic scenarios (30 ripple and 10 contradiction cases) with synthetic records. Do not treat a command being listed here as proof that it passed on a judge's machine; use the observed output from the final public checkout. The benchmark is not an external comparison.

### Observed local verification — 10 Dec 2026

- `npm run build`, `npm run typecheck`, and `npm run verify:relate` exited successfully against `@relate/relate` 1.5.0.
- `npm test` passed 23 tests with no failures.
- `npm run benchmark` passed all 40 synthetic scenarios: 30 ripple shapes and 10 contradiction/control cases. The reported query timings vary by machine and are not a competitor comparison.
- A manual browser walkthrough used a separate synthetic sample workspace. It exercised a two-hop decision ripple, saved version and approval history, isolated scenario comparison, graph question with evidence, conflict resolution, task-owner notification review, and separate acknowledgement. The map returned all 34 records in that workspace. The notification modal fixes were retested in this run.
- The overview was also checked at a 390 × 844 CSS-pixel viewport. This is a manual visual check, not an automated browser matrix.

Major capability limits remain: one local device, no arbitrary text or document extraction, no LLM, no external notifications, no native Relate snapshot/diff, and no guarantee beyond the benchmark's named graph shapes. These limits should be stated during judging rather than hidden in the demo. A timed, evidence-faithful recording outline is in [demo-script.md](demo-script.md); it is a cue sheet, not a submitted or recorded video.

