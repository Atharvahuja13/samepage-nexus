export const LABELS = Object.freeze([
  "Project", "Person", "Decision", "Assumption", "Task", "Artifact",
  "Contradiction", "Notification", "Acknowledgement", "Scenario"
]);

export const RELATIONSHIPS = Object.freeze([
  "PROPOSED", "APPROVED", "OWNS", "SUPERSEDED_BY", "DEPENDS_ON", "ASSUMES",
  "CONFLICTS_WITH", "DETECTED_BETWEEN", "EVIDENCES", "SUPPORTS", "BELONGS_TO",
  "RECEIVES", "ABOUT", "ACKNOWLEDGED", "BRANCHED_FROM", "OVERRIDES"
]);

export const GRAPH_SCHEMA = Object.freeze({
  nodes: LABELS,
  relationships: RELATIONSHIPS,
  direction: "A dependent points to what it depends on; downstream analysis walks incoming edges from a changed decision."
});
