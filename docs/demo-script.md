# Demo script

Target length: about 2 minutes. Use the real local app and a fresh sample session. This is a script for a future live walkthrough or recording; no video has been recorded. Show live UI output and the actual Relate query rather than presenting a pre-rendered path as proof.

## 0:00–0:12 — State the problem

Start the app with `npm run demo`, open the printed loopback URL, and choose **Open sample workspace**.

> “A team makes a decision, then changes it. The hidden risk is the work that still depends on the old choice. SamePage Nexus uses a local Relate graph to trace that work and show its evidence.”

## 0:12–0:42 — Change one decision, find downstream work

Open **Decision ripple**, select **Authentication for the pilot**, and preview **Passkey sign-in**. Open a multi-hop result.

> “The task points to the decision it depends on. So Nexus asks Relate to traverse incoming dependency edges. This path runs through an assumption and reaches work several hops away. Each result shows the path, what value that work expected, and the evidence attached to the relationship.”

When recording a changed decision in the app, point out that the new version captures the acting member and approval time in its history. New proposals remain proposed until a member uses **Approve proposal**; that action records the approver and timestamp in the graph.

Point out one confirmed and one inferred relationship. Explain that a value mismatch is marked for rework, while an inferred edge is marked for verification. Keep the actual app result visible long enough to inspect.

## 0:42–0:56 — Inspect the real Relate call

Open **Inspect Relate graph** and show the active session `.rl` path, graph counts, and returned Cypher.

> “This session has its own persistent Relate file. The query walks incoming `DEPENDS_ON` and `ASSUMES` relationships, with a five-hop bound. The shared demo seed remains separate.”

## 0:56–1:22 — Review a structured contradiction

Open **Contradiction radar** and select the two pilot API freeze tasks. Show their shared `commitmentKey`, different deadlines, and both evidence quotes.

> “These are two active tasks with the same explicit commitment key and different due dates. Both have linked evidence. Nexus labels the candidate inferred because a person still needs to decide whether it is a real conflict. It does not mine arbitrary documents for commitments.”

## 1:22–1:42 — Resolve and acknowledge

Resolve the task conflict by choosing the record that stands and entering a short rationale. Open the affected owner's in-app notification and acknowledge it.

> “A teammate selects the position to keep. The other task is cancelled, the resolution is recorded, and affected owners get an in-app notice they can acknowledge.”

## 1:42–1:57 — Compare another future

Open **Alternate realities**, create a what-if for the authentication decision, and show baseline beside alternative.

> “This candidate lives in a separate decision branch in the same graph. Nexus runs the actual traversal against both and compares the results. It does not change the current decision.”

## 1:57–2:00 — Close

> “One changed decision, traced through real relationships, with the people and evidence needed to resolve the ripple.”

## Optional authoring insert

If there is room, create a task or decision using the form. Show its required evidence note and, for a task, its owner, due date, prerequisite decision, and shared commitment key. To produce a new deadline candidate, create two active tasks with the same commitment key, different due dates, and separate evidence notes, then run the radar. This is a rule over explicitly entered structured records, not automatic text extraction.

For a proposal approval insert, create a decision proposal, select it, and use **Approve proposal**. Show the recorded member/time and approval relationship in the decision history or graph inspector. The authenticated endpoint is `POST /api/decisions/:id/approve`; it accepts only a current proposed decision. A later change to an existing decision creates an approved version and records that actor's approval as part of the version change.

Contradiction candidates have `open`, `cleared`, or `resolved` status. A later radar scan clears an open candidate whose rule no longer holds; the same exact record pair and values/dates can reopen it. Resolved entries remain in history, and changed values or dates create a new candidate ID. Keep this as an optional exploration if it extends the two-minute walkthrough.

## Capture notes

- Use a fresh sample session if you want a clean graph. The sample store is persistent; runtime session files are not automatically deleted.
- Run the actual UI actions on screen. Do not fabricate graph paths, query output, benchmark numbers, response times, or AI capabilities.
- The 40 benchmark scenarios are synthetic cases and controls, not a competitor comparison or a production-scale performance claim.
- The current automated suite contains 18 functional tests. Run the checks locally and use the observed output; do not add a passing-test claim to the recording unless the commands have actually passed in the environment being shown.
- The video checklist calls for a 1–2 minute video. This 2-minute script is only a rehearsal outline; record and review a compliant final cut before submission.
