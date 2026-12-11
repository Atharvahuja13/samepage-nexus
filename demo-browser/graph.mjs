import { RULE, tasks, edges, expected } from "./fixture.mjs";

export const TRACE = `MATCH p = (work:Work)-[:DEPENDS_ON*1..5]->(rule:Work {id: $id})
WHERE work.id <> rule.id
RETURN work.id AS id, length(p) AS hops,
       [n IN nodes(p) | n.title] AS path,
       [e IN relationships(p) | e.certainty] AS certainty,
       [e IN relationships(p) | e.expected] AS expectations,
       [e IN relationships(p) | e.quote] AS evidence
ORDER BY hops, id`;

const run = (db, text, params = {}, readOnly = false) => {
  const result = JSON.parse(db.execute(text, JSON.stringify(params), readOnly ? { readOnly: true } : null));
  if (result.error) throw new Error(result.error.message ?? JSON.stringify(result.error));
  return result.rows;
};
const tx = (db, fn) => {
  db.begin();
  try { const output = fn(); db.commit(); return output; }
  catch (e) { db.rollback(); throw e; }
};

export function openReviewLab(db) {
  db.setStatementTimeout(5000);
  const select = (cypher, p) => run(db, cypher, p, true);
  const mutate = (cypher, p) => run(db, cypher, p);
  const revision = () => select("MATCH (d:Decision {id:'release'}) RETURN d.version AS version, d.value AS value")[0];
  const reviews = () => select("MATCH (r:Review) RETURN r.id AS id, r.owner AS owner, r.version AS version, r.status AS status, r.proof AS proof ORDER BY version, id");
  const allReceipts = () => select(`MATCH (a:Receipt)-[:ACKNOWLEDGES]->(n:Review)-[:FOR_VERSION]->(r:Revision)
    RETURN a.id AS id, a.owner AS owner, r.version AS version, n.id AS review ORDER BY version, id`);

  if (!revision()) {
    tx(db, () => {
      mutate(`UNWIND $nodes AS row CREATE (:Work {id: row.id, title: row.title, owner: row.owner, text: row.text, kind: row.kind})`,
        { nodes: [{ id: RULE.id, title: RULE.title, owner: "", text: "", kind: "Rule" }, ...tasks] });
      mutate(`UNWIND $edges AS edge
        MATCH (a:Work {id: edge.from}), (b:Work {id: edge.to})
        CREATE (a)-[:DEPENDS_ON {certainty: edge.certainty, expected: edge.expected, quote: edge.quote}]->(b)`, { edges });
      mutate(`CREATE (d:Decision {id:'release', version:1, value:$value})-[:HAS_REVISION]->(r:Revision {id:'revision-1', version:1, value:$value})
        CREATE (:Review {id:'tag-v1', owner:'Maya', version:1, status:'pending', proof:$proof})-[:FOR_VERSION]->(r)`,
        { value: RULE.before, proof: JSON.stringify({ title: tasks[0].title, path: [tasks[0].title, RULE.title], source: RULE.source, evidence: [edges[0].quote] }) });
    });
  }

  const analyze = (value) => {
    if (![RULE.before, RULE.after].includes(value)) throw new Error("Select a supported proposal.");
    const paths = select(TRACE, { id: RULE.id });
    const classify = (path) => {
      if (path.certainty.some((c, n) => c !== "confirmed" || !path.evidence[n])) return "review";
      if (path.expectations.some((x) => x && x !== value)) return "rework";
      return "connected";
    };
    const order = { rework: 0, review: 1, connected: 2 };
    const byId = new Map();
    for (const p of paths) {
      p.state = classify(p);
      const old = byId.get(p.id);
      if (!old || order[p.state] < order[old.state]) byId.set(p.id, p);
    }
    return tasks.map((t) => ({ ...t, ...(byId.get(t.id) ?? { state: "unrelated", hops: 0, path: [], evidence: [], certainty: [] }) }));
  };

  const apply = (value, expectedVersion) => tx(db, () => {
    const before = revision();
    if (before.version !== expectedVersion) throw new Error("This proposal is stale. Recheck the current revision.");
    if (before.value === value) throw new Error("There is no change to apply.");
    const work = analyze(value).filter((x) => x.state === "rework");
    const next = before.version + 1;
    const revisionId = `revision-${next}`;
    mutate(`MATCH (d:Decision {id:'release'}) SET d.version = $version, d.value = $value
      CREATE (d)-[:HAS_REVISION]->(:Revision {id:$revisionId, version:$version, value:$value, source:$source})`,
      { version: next, value, revisionId, source: RULE.source });
    mutate("MATCH (r:Review) WHERE r.status = 'pending' AND r.version < $current SET r.status = 'superseded'", { current: next });
    for (const item of work) {
      mutate(`MATCH (v:Revision {id:$revisionId}) CREATE
        (:Review {id:$id, owner:$owner, version:$version, status:'pending', proof:$proof})-[:FOR_VERSION]->(v)`,
        { revisionId, id: `${item.id}-v${next}`, owner: item.owner, version: next,
          proof: JSON.stringify({ title: item.title, path: [...item.path], evidence: item.evidence, source: RULE.source }) });
    }
    return { version: next, created: work.length };
  });

  const acknowledge = (id, actor, expectedVersion) => tx(db, () => {
    const now = revision();
    const review = select("MATCH (r:Review {id:$id}) RETURN r.version AS version, r.owner AS owner, r.status AS status", { id })[0];
    if (!review || review.owner !== actor) throw new Error("Only the named owner can acknowledge this review.");
    if (review.version !== expectedVersion || review.version !== now.version || review.status === "superseded") {
      throw new Error(`Revision ${review.version} is not the active revision ${now.version}. No receipt was created.`);
    }
    if (review.status === "acknowledged") return { id: `ack-${id}`, alreadyRecorded: true };
    mutate(`MATCH (r:Review {id:$id}) SET r.status='acknowledged'
      CREATE (:Receipt {id:$ack, owner:$owner})-[:ACKNOWLEDGES]->(r)`, { id, owner: actor, ack: `ack-${id}` });
    return { id: `ack-${id}`, alreadyRecorded: false };
  });

  function compare(value) {
    const actual = analyze(value), gold = new Set(expected[value].rework);
    const metrics = (ids) => {
      const keep = new Set(ids);
      return { tp: [...keep].filter((id) => gold.has(id)).length, fp: [...keep].filter((id) => !gold.has(id)).length,
        fn: [...gold].filter((id) => !keep.has(id)).length };
    };
    return { graph: metrics(actual.filter((a) => a.state === "rework").map((a) => a.id)),
      reach: metrics(actual.filter((a) => a.hops > 0).map((a) => a.id)),
      phrase: metrics(tasks.filter((a) => /github topic/i.test(a.text)).map((a) => a.id)) };
  }
  return { analyze, apply, acknowledge, revision, reviews, allReceipts, compare };
}
