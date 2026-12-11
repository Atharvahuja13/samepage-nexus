import { traceRuntime } from "./runtime-benchmark.mjs";

export function addObservedImports(inputs, capture) {
  if (capture.numpy !== "1.26.4" || capture.pandas !== "2.2.1") throw Error("Wrong baseline capture.");
  const nodes = new Set(inputs.nodes.map((n) => n.id));
  const edges = new Map(inputs.edges.map((e) => [JSON.stringify([e.fromId,e.toId]), {...e,basis:"Declared requirement"}]));
  for (const {fromId,toId,seenWhile} of capture.phases) {
    if (!nodes.has(fromId) || !nodes.has(toId) || fromId===toId ||
        !Array.isArray(seenWhile) || !seenWhile.length || seenWhile.some((x)=>!nodes.has(x))) {
      throw Error("Invalid observed import evidence.");
    }
    const key=JSON.stringify([fromId,toId]);
    if (edges.has(key)) continue;
    edges.set(key,{fromId,toId,blocksTarget:false,url:"",
      basis:"Observed import on NumPy 1.26.4",requirement:"Observed while importing " + seenWhile.join(", ")});
  }
  return {...inputs,edges:[...edges.values()]};
}

export const FIX_TRACE = `MATCH p=(dependent:ClosurePackage)-[:NEEDS*1..6]->(changed:ClosurePackage {id:$id})
RETURN dependent.id AS id, length(p) AS hops, [n IN nodes(p) | n.id] AS packages,
       [e IN relationships(p) | e.basis] AS basis
ORDER BY hops,id`;

export function predictRepair(db, inputs, capture, packageId = "pandas") {
  const combined = addObservedImports(inputs,capture);
  if (!combined.nodes.some(x=>x.id===packageId)) throw Error("Unknown changed package.");
  const query=(stmt,p,readOnly=false)=>{
    const result=JSON.parse(db.execute(stmt,JSON.stringify(p),readOnly?{readOnly:true}:null));
    if (result.error) throw Error(result.error.message??"Relate query failed.");
    return result.rows;
  };
  db.setStatementTimeout(5000);
  db.begin();
  try {
    query("UNWIND $ns AS n CREATE (:ClosurePackage {id:n.id})",{ns:combined.nodes});
    query(`UNWIND $es AS e MATCH (a:ClosurePackage {id:e.fromId}),(b:ClosurePackage {id:e.toId})
      CREATE (a)-[:NEEDS {basis:e.basis}]->(b)`,{es:combined.edges});
    db.commit();
  } catch(error) { db.rollback(); throw error; }
  const paths=query(FIX_TRACE,{id:packageId},true);
  const trace=traceRuntime(db,combined);
  const affected=new Map();
  for (const path of paths) if (path.id!==packageId && !affected.has(path.id)) affected.set(path.id,path);
  return {packageId,trace,affected:[...affected.values()]};
}

export function assessRepair(plan, unmodified, intervention) {
  if (unmodified.numpy!=="2.0.0" || intervention.numpy!=="2.0.0" || intervention.pandas!=="2.2.2" || plan.packageId!=="pandas") {
    throw Error("Unexpected comparison environments.");
  }
  const affected = new Set([plan.packageId,...plan.affected.map((p)=>p.id)]);
  return plan.trace.map(({id})=>{
    const before=unmodified.imports[id], after=intervention.imports[id];
    const state=typeof before?.passed!=="boolean"||typeof after?.passed!=="boolean"?"unresolved":
      !before.passed&&after.passed?"recovered":
      !after.passed&&before.passed?"regression":
      before.passed?"passed-before":"still-failing";
    return {id,affected:affected.has(id),state,error:after?.error??null};
  });
}
