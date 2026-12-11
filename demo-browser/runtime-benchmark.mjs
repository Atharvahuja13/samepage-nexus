// Prediction uses metadata-only inputs. The independently executed import
// probes are supplied only to compareRuntime() after Relate has returned.
export const RUNTIME_TRACE = `MATCH p=(consumer:Distribution)-[:REQUIRES*1..6]->(root:Distribution {id:'numpy'})
RETURN consumer.id AS id, length(p) AS hops,
       [n IN nodes(p) | n.id] AS names,
       [e IN relationships(p) | e.requirement] AS requirements,
       [e IN relationships(p) | e.blocksTarget] AS cap,
       [e IN relationships(p) | e.binaryReview] AS binary,
       [e IN relationships(p) | e.url] AS sources,
       [e IN relationships(p) | e.basis] AS basis
ORDER BY hops, id`;

export function traceRuntime(db, inputs) {
  const { nodes, edges } = inputs;
  const nodesById = new Map(nodes.map((n) => [n.id, n]));
  if (nodesById.size !== nodes.length || !nodesById.has("numpy")) throw new TypeError("Invalid input distributions");
  const query = (stmt, params, readOnly=false) => {
    const value = JSON.parse(db.execute(stmt, JSON.stringify(params), readOnly ? {readOnly:true}:null));
    if (value.error) throw Error(value.error.message ?? "Runtime audit query failed.");
    return value.rows;
  };
  db.setStatementTimeout(5000);
  db.begin();
  try {
    query("UNWIND $nodes AS n CREATE (:Distribution {id:n.id})", { nodes });
    query(`UNWIND $edges AS e MATCH (a:Distribution {id:e.fromId}), (b:Distribution {id:e.toId})
      CREATE (a)-[:REQUIRES {requirement:e.requirement, blocksTarget:e.blocksTarget, binaryReview:e.binaryReview, url:e.url, basis:e.basis}]->(b)`,
    { edges: edges.map((e) => ({ ...e, basis: e.basis || "Declared requirement", binaryReview: nodesById.get(e.fromId)?.compiledWheel === true && e.toId === "numpy" })) });
    db.commit();
  } catch (e) { db.rollback(); throw e; }
  const paths = query(RUNTIME_TRACE, {}, true);
  return nodes.filter((n) => n.id !== "numpy").map((n) => {
    const linked = paths.filter((p) => p.id === n.id);
    const directCap = linked.some((p) => p.hops === 1 && p.cap[0]);
    const selected = linked.find((p) => p.cap.at(-1)) ?? linked.find((p) => p.binary.at(-1));
    const explanation = selected ?? linked[0];
    return { id:n.id, version:n.version, module:n.module, directCap, linked:linked.length !== 0,
      review:Boolean(selected), cause: selected ? (selected.cap.at(-1) ? "Declared constraint" : "Compiled wheel requires NumPy") : null,
      route: explanation ? explanation.names.map((name,i) => ({
        name, requirement:explanation.requirements[i]??null, url:explanation.sources[i]??null, basis:explanation.basis[i]??null
      })) : [] };
  });
}

export function compareRuntime(traces, probes) {
  if (probes.length !== 2 || probes[0].numpy !== "1.26.4" || probes[1].numpy !== "2.0.0")
    throw new TypeError("Unexpected probe environments");
  const rows = traces.map((t) => {
    const before = probes[0].imports[t.id], after = probes[1].imports[t.id];
    const observed = before?.passed !== true || typeof after?.passed !== "boolean" ? "unresolved" :
      after.passed ? "passed-both" : "failed-on-2";
    return { ...t, observed, error:after?.error??null };
  });
  const metrics = {};
  for (const [name, key] of [["graph","review"],["direct","directCap"],["reachability","linked"]]) {
    const result = { caught:0, missed:0, extraReview:0, cleared:0, unresolved:0 };
    for (const row of rows) {
      if (row.observed === "unresolved") result.unresolved++;
      else if (row.observed === "failed-on-2") result[row[key]?"caught":"missed"]++;
      else result[row[key]?"extraReview":"cleared"]++;
    }
    metrics[name] = result;
  }
  return { rows, metrics };
}
