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
| 0:00–0:08 | Start on the Project Helios overview. | “A small team decision can quietly change work several steps away. SamePage Nexus makes those dependencies visible before the team commits.” |
| 0:08–0:21 | Open **Alternate realities**. Select **Authentication for the pilot**, enter **Passkey sign-in**, and choose **Compare graph impact**. | “First I compare a passkey what-if. Nexus stores a separate scenario record and traverses both the baseline and the alternative; the approved decision history stays unchanged.” |
| 0:21–0:44 | Open **Decision ripple**. Select **Mobile callback contract**, preview **Passkey sign-in**, and show the returned paths, owners, dates, confidence labels, and evidence. | “Now I preview the decision change. A task points to its prerequisite, so Nexus follows those real relationships backward from the decision. The path reaches the mobile pilot build and partner QA two hops away. Each relationship carries its stored evidence and certainty.” |
| 0:44–0:53 | Expand **Inspect the exact traversal direction**; briefly show the returned Cypher. | “This is the Cypher traversal executed by Relate. The persistent graph stores tasks pointing to prerequisites, so the query follows incoming dependency edges.” |
| 0:53–1:08 | Choose **Change decision with this value**, enter a concise reason, confirm, then open **Decision history**. | “After reviewing the impact, I record a new approved version. Nexus preserves the superseded value, the rationale, and the approval in the graph.” |
| 1:08–1:30 | Switch the synthetic identity to **Mei Tan**. Open **Review** on the partner QA notice, inspect its saved two-hop path and quotes, then choose **Acknowledge v2**. | “Mei sees the evidence as it was when version 2 was committed. Her receipt records that she reviewed that exact version, without approving the decision or closing the task.” |
| 1:30–1:52 | Open **Contradiction radar**. Show the pilot API deadline conflict, both source quotes, and resolve it by keeping the Friday freeze. | “The radar finds two entered records that give the same commitment different deadlines. It shows the source quotes, labels the match as inferred, and records the human-selected resolution.” |
| 1:52–2:00 | Return to the graph inspector or overview. | “The core workflow runs locally on a persistent Relate store, with no API key or model call.” |

## Recording checks

- Keep the actual application visible while describing it; do not add mock graph paths, counts, timings, or outcomes.
- The sample graph is synthetic. The graph-question feature uses bounded deterministic rules; it does not call a language model or search arbitrary documents.
- The scenario branch is represented as graph records and compared with real Relate traversals. It is not a native Relate database snapshot.
- Capture the current UI and current outputs. If a click takes longer than planned, trim narration rather than speed up or conceal a failure.
- Make the final video accessible without sign-in or payment and verify the public link before entering it in Devpost.

## Optional reproducibility check

After acknowledging the partner QA review for v2, save a different value as v3
using a fresh impact preview. Mei's v3 notice requires a new acknowledgement.
Open the old notice from the inbox via **View history** to see its unchanged path,
quotes, and v2 receipt. In the HTTP tests, an acknowledgement sent from a stale
tab for a superseded version is rejected, even with that notice's correct old ID.
