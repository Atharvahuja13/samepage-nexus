const topics = [
  ["pilot-auth", "Pilot authentication", "Email magic link", "Passkey sign-in"],
  ["api-freeze", "Pilot API freeze", "Freeze Friday at 16:00", "Keep endpoints open through Monday"],
  ["token-contract", "Invitation token contract", "Reuse the sign-in token", "Issue a separate invitation token"],
  ["retention", "Analytics retention", "Keep events for 30 days", "Keep events for 90 days"],
  ["launch-date", "Pilot launch date", "Launch on 18 December", "Launch on 8 January"],
  ["region", "First launch region", "Singapore only", "Singapore and Malaysia"],
  ["payment", "Pilot payment provider", "Use Provider A", "Use Provider B"],
  ["offline-mode", "Offline editing policy", "Queue edits locally", "Require a live connection"],
  ["file-format", "Customer export format", "CSV only", "CSV and JSON"],
  ["identity", "Workspace identity model", "Email address is the key", "Use a generated member ID"],
  ["notifications", "Default notification setting", "Daily digest", "Immediate alerts"],
  ["audit-log", "Audit history retention", "Keep 30 days", "Keep one year"],
  ["mobile-scope", "Mobile pilot scope", "Read-only mobile", "Allow mobile edits"],
  ["accessibility", "Accessibility target", "WCAG 2.2 AA", "WCAG 2.2 AAA"],
  ["backup-window", "Backup window", "Nightly at 02:00", "Every six hours"],
  ["search-index", "Search indexing", "Index titles only", "Index titles and notes"],
  ["invite-expiry", "Invitation expiry", "Seven days", "Twenty-four hours"],
  ["review-gate", "Release review gate", "One reviewer", "Two reviewers"],
  ["api-version", "Public API versioning", "Version in the path", "Version in a header"],
  ["support-hours", "Pilot support hours", "Business hours", "Always on"],
  ["data-region", "Primary data region", "Singapore", "Tokyo"],
  ["session-length", "Session lifetime", "Eight hours", "Thirty minutes"],
  ["document-owner", "Document ownership", "Project owned", "Author owned"],
  ["qa-entry", "QA entry criteria", "API frozen", "Partner approval received"],
  ["feature-flags", "Feature flag strategy", "One pilot flag", "Per-workspace flags"],
  ["sync-policy", "Conflict sync policy", "Latest edit wins", "Ask a reviewer"],
  ["metrics", "Pilot success metric", "Weekly active teams", "Completed workflows"],
  ["onboarding", "Team onboarding", "Guided setup", "Self-serve setup"],
  ["attachments", "Attachment limit", "10 MB", "50 MB"],
  ["deprecation", "API deprecation notice", "30 days", "90 days"]
];

const topologyNames = ["chain", "diamond", "branch", "cycle-bounded", "chain-bounded"];

export const rippleCases = topics.map(([topic, title, expectedValue, proposedValue], index) => {
  const topology = topologyNames[index % topologyNames.length];
  const depth = topology === "chain" ? (index % 5) + 1 : topology === "chain-bounded" ? 7 : 5;
  const reportedDepth = Math.min(depth, 5);
  const mismatch = index % 2 === 1;
  const hasInference = index % 4 === 0;
  const inferredHop = topology === "chain" && hasInference ? Math.max(1, Math.ceil(depth / 2)) : null;
  const inferredEveryEdge = topology !== "chain" && hasInference;
  const totalCount = topology === "diamond" ? 3 : topology === "branch" ? 5 : reportedDepth;
  const directCount = topology === "diamond" || topology === "branch" ? 2 : 1;
  const inferredCount = inferredEveryEdge ? totalCount : inferredHop ? reportedDepth - inferredHop + 1 : 0;

  return Object.freeze({
    id: `ripple-${String(index + 1).padStart(2, "0")}`,
    topic,
    title,
    expectedValue,
    proposedValue: mismatch ? proposedValue : expectedValue,
    topology,
    depth,
    inferredHop,
    inferredEveryEdge,
    mismatch,
    expected: Object.freeze({
      totalCount,
      directCount,
      hiddenCount: totalCount - directCount,
      reworkCount: mismatch ? totalCount : 0,
      inferredCount
    })
  });
});

export const contradictionCases = topics.slice(0, 10).map(([topic]) => Object.freeze({
  id: `contradiction-${topic}`,
  topic,
  expectedConflicts: 1,
  controlTopic: `${topic}-same-value-control`,
  expectedControlConflicts: 0
}));

export const benchmarkCaseCount = rippleCases.length + contradictionCases.length;
