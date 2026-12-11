export const CYPHER = Object.freeze({
  ripple: `
MATCH p=(root:Decision {id: $decisionId})<-[:DEPENDS_ON|ASSUMES*1..5]-(affected)
RETURN p
`,
  directRipple: `
MATCH p=(root:Decision {id: $decisionId})<-[:DEPENDS_ON|ASSUMES*1]-(affected)
RETURN p
`,
  decisionById: `MATCH (d:Decision {id: $decisionId}) RETURN d`,
  currentDecisions: `MATCH (d:Decision {current: true}) RETURN d ORDER BY d.updatedAt DESC`,
  history: `
MATCH (older:Decision {chainId: $chainId})
RETURN older
ORDER BY older.version ASC
`,
  graphNodes: `MATCH (n) RETURN n LIMIT 400`,
  graphEdges: `MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 800`,
  graphCounts: `MATCH (n) RETURN labels(n)[0] AS label, count(*) AS count`,
  conflictPairs: `
MATCH (a:Decision {current: true}), (b:Decision {current: true})
WHERE a.topicKey = b.topicKey AND a.topicKey IS NOT NULL
  AND a.value <> b.value AND a.id < b.id
RETURN a, b
`,
  taskDeadlinePairs: `
MATCH (a:Task), (b:Task)
WHERE a.commitmentKey = b.commitmentKey AND a.commitmentKey IS NOT NULL
  AND a.id < b.id AND a.dueAt <> b.dueAt
  AND a.status <> 'done' AND a.status <> 'cancelled'
  AND b.status <> 'done' AND b.status <> 'cancelled'
MATCH (ea:Artifact)-[:EVIDENCES]->(a), (eb:Artifact)-[:EVIDENCES]->(b)
WHERE ea.quote IS NOT NULL AND eb.quote IS NOT NULL
RETURN a, b, ea, eb
`,
  conflictExists: `
MATCH (a:Decision {id: $aId})-[r:CONFLICTS_WITH]-(b:Decision {id: $bId})
RETURN count(r) AS count
`,
  owners: `
MATCH (person:Person)-[:OWNS]->(work)
WHERE work.id = $workId
RETURN person
`,
  evidenceFor: `
MATCH (artifact:Artifact)-[:EVIDENCES|SUPPORTS]->(claim)
WHERE claim.id = $claimId
RETURN artifact
`,
  contradictionList: `MATCH (c:Contradiction) RETURN c ORDER BY c.createdAt DESC`,
  notifications: `
MATCH (n:Notification {userId: $userId})
OPTIONAL MATCH (n)-[:ABOUT]->(c:Contradiction)
OPTIONAL MATCH (n)-[:ABOUT]->(d:Decision)
RETURN n, c, d ORDER BY n.createdAt DESC
`,
  scenarioList: `MATCH (s:Scenario) RETURN s ORDER BY s.createdAt DESC`,
  exportNodes: `MATCH (n) RETURN labels(n) AS labels, properties(n) AS properties`,
  exportEdges: `
MATCH (a)-[r]->(b)
RETURN a.id AS sourceId, type(r) AS type, properties(r) AS properties, b.id AS targetId
`
});

export const DECISION_RIPPLE_DIRECTION = "MATCH p=(root:Decision {id: $decisionId})<-[:DEPENDS_ON|ASSUMES*1..5]-(affected) RETURN p";
