export const RULE = Object.freeze({
  id: "repo-rule",
  title: "Public repository topic",
  before: "Optional",
  after: "Required",
  date: "2026-11-13",
  source: "https://relate.devpost.com/rules",
  quote: "the public repository must be tagged with the GitHub topic relate",
  context: "The public rules note a Nov 13 update. The team and its earlier plan are illustrative, not a historical reconstruction."
});

export const tasks = Object.freeze([
  { id: "tag", title: "Verify the repository tag", owner: "Maya", text: "Review the GitHub topic and confirm the repository metadata.", kind: "Task" },
  { id: "handoff", title: "Prepare the judge handoff", owner: "Daniel", text: "Send the onboarding link after the release checklist passes.", kind: "Task" },
  { id: "readme", title: "Check the setup guide", owner: "Maya", text: "Mention the GitHub topic in the setup documentation.", kind: "Task" },
  { id: "mirror", title: "Check the team’s mirror", owner: "Daniel", text: "Confirm whether we need to update the secondary repository.", kind: "Task" },
  { id: "art", title: "Review cover art", owner: "Maya", text: "Consider decorative GitHub topic artwork for the cover graphic.", kind: "Task" },
  { id: "theme", title: "Choose a slide theme", owner: "Daniel", text: "Review two palette options with the team.", kind: "Task" }
]);

export const edges = Object.freeze([
  { from: "tag", to: RULE.id, certainty: "confirmed", expected: "Optional", quote: "Illustrative checklist: leaving the topic blank is acceptable." },
  { from: "handoff", to: "tag", certainty: "confirmed", expected: "Optional", quote: "Illustrative handoff: the judge link is ready once the repository checklist passes." },
  { from: "readme", to: RULE.id, certainty: "confirmed", expected: "", quote: "Illustrative writing brief: confirm the setup commands and documented topic." },
  { from: "mirror", to: RULE.id, certainty: "unknown", expected: "", quote: "" }
]);

// Explicit fixtures, not an independent or held-out evaluation.
export const expected = Object.freeze({
  Required: { rework: ["tag", "handoff"], review: ["mirror"], connected: ["readme"], unrelated: ["art", "theme"] },
  Optional: { rework: [], review: ["mirror"], connected: ["tag", "handoff", "readme"], unrelated: ["art", "theme"] }
});
