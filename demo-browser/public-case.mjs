import { PUBLIC_CASE } from "./public-case-input.mjs";

export const PUBLIC_CASE_TRACE = `MATCH p = (pkg:Package)-[:DEPENDS_ON*1..4]->(upstream:Package {id: $id})
RETURN pkg.id AS id, length(p) AS hops,
       [n IN nodes(p) | n.name] AS names,
       [e IN relationships(p) | e.upper] AS caps,
       [e IN relationships(p) | e.published] AS dates,
       [e IN relationships(p) | e.title] AS titles,
       [e IN relationships(p) | e.excerpt] AS excerpts,
       [e IN relationships(p) | e.url] AS urls
ORDER BY hops, id`;

const date = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
const semantic = (value) => /^\d+\.\d+\.\d+$/.test(value);
const source = (now, row) => {
  if (!date(row.published) || row.published > now) throw new Error("Evidence is newer than the replay date.");
  if (!row.title || !row.excerpt || !/^https:\/\//.test(row.url)) throw new Error("Evidence is missing a title, excerpt, or primary-source link.");
};
const reaches = (a, b) => {
  const aa = a.split(".").map(Number), bb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (aa[i] !== bb[i]) return aa[i] > bb[i];
  return true;
};

export function runPublicCase(db, input = PUBLIC_CASE) {
  if (!date(input.asOf) || !semantic(input.proposal)) throw new Error("Invalid dated proposal.");
  source(input.asOf, input.upstream);
  const nodes = [input.upstream, ...input.packages];
  const ids = new Set(nodes.map(({ id }) => id));
  if (ids.size !== nodes.length) throw new Error("Duplicate package ID.");
  const seen = new Set();
  for (const edge of input.dependencies) {
    source(input.asOf, edge);
    const pair = JSON.stringify([edge.from, edge.to]);
    if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to || seen.has(pair)
      || (edge.upper !== "" && !semantic(edge.upper))) throw new Error("Invalid dependency evidence.");
    seen.add(pair);
  }
  const query = (cypher, params, readOnly = false) => {
    const result = JSON.parse(db.execute(cypher, JSON.stringify(params), readOnly ? { readOnly: true } : null));
    if (result.error) throw new Error(result.error.message ?? JSON.stringify(result.error));
    return result.rows;
  };
  db.setStatementTimeout(5000);
  db.begin();
  try {
    query("UNWIND $nodes AS node CREATE (:Package {id:node.id, name:node.name})",
      { nodes: nodes.map(({ id, name }) => ({ id, name })) });
    query(`UNWIND $edges AS edge MATCH (a:Package {id:edge.from}), (b:Package {id:edge.to})
      CREATE (a)-[:DEPENDS_ON {upper:edge.upper, published:edge.published, title:edge.title, excerpt:edge.excerpt, url:edge.url}]->(b)`, { edges: input.dependencies });
    db.commit();
  } catch (err) {
    db.rollback();
    throw err;
  }
  const paths = query(PUBLIC_CASE_TRACE, { id: input.upstream.id }, true);
  const candidates = input.packages.map(({ id, name, version }) => {
    const routes = paths.filter((r) => r.id === id).map((r) => ({
      hops: r.hops, packages: r.names, directBlock: r.hops === 1 && r.caps[0] !== "" && reaches(input.proposal, r.caps[0]),
      leadsToBlock: r.hops > 1 && r.caps.at(-1) !== "" && reaches(input.proposal, r.caps.at(-1)),
      evidence: r.names.slice(0, -1).map((from, i) => ({
        from, to: r.names[i+1], upper: r.caps[i] || null,
        published: r.dates[i], title: r.titles[i], excerpt: r.excerpts[i], url: r.urls[i]
      }))
    }));
    const state = routes.some((r) => r.directBlock) ? "blocked"
      : routes.some((r) => r.leadsToBlock) ? "review-dependency" : "no-known-block";
    return { id, name, version, state, routes };
  });
  return { case: input.id, asOf: input.asOf, proposal: input.proposal, candidates };
}

// Compare later-source labels against a report that is already produced from
// earlier data. Missing labels stay unknown, never implicitly negative.
export function compareOutcomes(report, outcomes) {
  const seen = new Set();
  const candidates = new Map(report.candidates.map((r) => [r.id, r]));
  const results = outcomes.map((release) => {
    if (!date(release.published) || release.published <= report.asOf || !candidates.has(release.id)
      || seen.has(release.id) || !semantic(release.version) || !release.description || !/^https:\/\//.test(release.url))
      throw new Error("Invalid independent release record.");
    seen.add(release.id);
    const candidate = candidates.get(release.id);
    return { ...release, name: candidate.name, flagged: candidate.state !== "no-known-block" };
  });
  return { results, matched: results.filter(({ flagged }) => flagged).length,
    documented: results.length, unlabelled: report.candidates.length - results.length };
}
