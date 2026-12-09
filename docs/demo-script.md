# Two-minute judge walkthrough

This is a recording cue sheet for the live application, not a video or a claim that a recording has been submitted. The official contest asks for a video of up to two minutes or a link to a working demo; if you submit a video, the entrant must do the filming, editing, and graphic design. Keep the final recording under 2:00 and use the synthetic sample workspace.

## Before recording

From a fresh checkout, run:

```sh
npm ci
npm run demo
```

Open the printed local address and choose **Open sample workspace**. Do not record installation time. Use the preloaded synthetic Project Helios data; do not enter personal or real team information.

## Timed walkthrough

| Time | Screen action | Narration cue |
| --- | --- | --- |
| 0:00–0:09 | Start on the Project Helios overview. | “A small team decision can quietly change work several steps away. SamePage Nexus makes those dependencies visible before the team commits.” |
| 0:09–0:27 | Open **Alternate realities**. Select **Authentication for the pilot**, enter **Passkey sign-in**, and choose **Compare graph impact**. | “I’ll test passkeys as a what-if. Nexus stores a separate scenario record and compares its Relate traversal with the current plan; the live decision stays unchanged.” |
| 0:27–0:53 | Open **Decision ripple**. Preview the same value. Show the returned paths, evidence, confidence labels, and a multi-hop impact. | “Now I preview the change. A task points to what it depends on, so Nexus follows those relationships backward from the decision. The path reaches the mobile callback contract, the mobile pilot build, and partner QA. Each link is marked confirmed or inferred, with its supporting evidence.” |
| 0:53–1:04 | Expand **Inspect the exact traversal direction**; briefly show the returned Cypher. | “This is the actual query returned by Relate. The sample graph is persistent, and the relationship direction is explicit.” |
| 1:04–1:20 | Choose **Change decision with this value**, enter a concise reason, confirm, then open **Decision history**. | “After reviewing the impact, I record the change. Nexus preserves the superseded version and rationale in the graph’s decision history.” |
| 1:20–1:42 | Open **Contradiction radar**. Show the task deadline conflict: the two active tasks share a commitment key but have different due dates. Show both evidence quotes and resolve it by selecting the team’s chosen record. | “The radar also finds conflicting deadlines for the same commitment and shows both source quotes. These are rule-based matches over entered records, not claims extracted from arbitrary documents.” |
| 1:42–1:55 | Open the affected notification, choose **Review**, and show the acknowledgement status. | “The resolution creates a local notification for the affected teammate, and the acknowledgement is tracked.” |
| 1:55–2:00 | Return to the graph inspector or overview. | “SamePage Nexus runs the core graph workflow locally on persistent Relate—no API key or model call.” |

## Recording checks

- Keep the actual application visible while describing it; do not add mock graph paths, counts, timings, or outcomes.
- The sample graph is synthetic. The graph-question feature is bounded and deterministic; it is not an LLM or open-ended document search.
- The scenario branch is represented as graph records and compared with real Relate traversals. It is not a native Relate database snapshot.
- Capture the current UI and current outputs. If a click takes longer than planned, trim narration rather than speed up or conceal a failure.
- Make the final video accessible without sign-in or payment and verify the public link before entering it in Devpost.
