export const CAPSULE_QUERY = `MATCH p=(n:CapsuleNode)-[:NEEDS*1..5]->(target:CapsuleNode {id:$target})
WHERE n.id <> target.id
RETURN n.id AS id, [x IN nodes(p) | x.id] AS path,
       [e IN relationships(p) | e.source] AS sources,
       [e IN relationships(p) | e.feature] AS features, length(p) AS hops
ORDER BY hops, id`;

const fail=(message)=>{ throw new Error(message); };
const txt=(x,max)=>typeof x==="string"&&x.trim()&&x.length<=max;
const id=(x)=>typeof x==="string"&&/^[a-zA-Z0-9_.-]{1,48}$/.test(x);
const plain=(x)=>x&&typeof x==="object"&&!Array.isArray(x);
const compare=(a,b)=>a<b?-1:a>b?1:0;

export function normalizeCapsule(data) {
  if (!plain(data)||!["nexus-retest/v1","nexus-retest/v2"].includes(data.format)||!txt(data.change,180)||!id(data.target)||
      !Array.isArray(data.nodes)||!data.nodes.length||data.nodes.length>30||
      !Array.isArray(data.edges)||data.edges.length>65) fail("Use a v1 or v2 case with 1–30 records and at most 65 links.");
  const scoped=data.format==="nexus-retest/v2";
  if (scoped&&(!Array.isArray(data.changedFeatures)||!data.changedFeatures.length||data.changedFeatures.length>16||
      data.changedFeatures.some(x=>!id(x))||new Set(data.changedFeatures).size!==data.changedFeatures.length)) {
    fail("A scoped case needs 1–16 distinct feature identifiers.");
  }
  const known=new Set();
  const nodes=data.nodes.map((n)=>{
    if (!plain(n)||!id(n.id)||known.has(n.id)||!txt(n.title,120)) fail("Invalid or duplicate record.");
    known.add(n.id);
    return {id:n.id,title:n.title.trim()};
  }).sort((a,b)=>compare(a.id,b.id));
  if (!known.has(data.target)) fail("The change target is missing from the case.");
  const used=new Set();
  const edges=data.edges.map((e)=>{
    if (!plain(e)||!known.has(e.from)||!known.has(e.to)||e.from===e.to||!txt(e.source,300))
      fail("Each link needs two distinct known records and a source.");
    const k=e.from+":"+e.to;
    if (used.has(k)) fail("Duplicate link.");
    used.add(k);
    if (scoped&&e.feature!=null&&!id(e.feature)) fail("Invalid link feature.");
    const base={from:e.from,to:e.to,source:e.source.trim()};
    return scoped?{...base,feature:e.feature??null}:base;
  }).sort((a,b)=>compare(a.from+":"+a.to,b.from+":"+b.to));
  const base={format:data.format,change:data.change.trim(),target:data.target,nodes,edges};
  return scoped?{...base,changedFeatures:[...data.changedFeatures].sort(compare)}:base;
}

async function hashCase(value) {
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(value)));
  return Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
}

export async function traceCapsule(db, data) {
  const normalized=normalizeCapsule(data);
  const query=(s,p,readOnly=false)=>{
    const r=JSON.parse(db.execute(s,JSON.stringify(p),readOnly?{readOnly:true}:null));
    if (r.error) fail(r.error.message??"Relate could not trace the case.");
    return r.rows;
  };
  db.setStatementTimeout(2000);
  db.begin();
  try {
    query("UNWIND $nodes AS x CREATE (:CapsuleNode {id:x.id})",normalized);
    query(`UNWIND $edges AS x MATCH (a:CapsuleNode {id:x.from}),(b:CapsuleNode {id:x.to})
      CREATE (a)-[:NEEDS {source:x.source,feature:x.feature}]->(b)`,
      {edges:normalized.edges.map(x=>({...x,feature:x.feature??""}))});
    db.commit();
  } catch (e) { db.rollback(); throw e; }
  const paths=query(CAPSULE_QUERY,{target:normalized.target},true);
  const scoped=normalized.format==="nexus-retest/v2";
  const changed=new Set(normalized.changedFeatures??[]);
  const byId=new Map(),byImpact=new Map();
  for (const p of paths) {
    if (!byId.has(p.id)) byId.set(p.id,p);
    // A feature is the contract used directly at the change target. Ignore
    // identically named contracts on unrelated upstream links.
    if (changed.has(p.features.at(-1))&&!byImpact.has(p.id)) byImpact.set(p.id,p);
  }
  // A link into the hop boundary may hide a longer path. Keep that limitation visible
  // even if a record also has a shorter route.
  const pathLimitReached=paths.some((p)=>p.hops===5);
  const target=normalized.nodes.find((n)=>n.id===normalized.target);
  const records=[{...target,path:[target.id],sources:[],...(scoped?{priority:"change-target"}:{})},
    ...normalized.nodes.filter((n)=>byId.has(n.id)).map((n)=>{
      const selected=byImpact.get(n.id)??byId.get(n.id);
      if (!scoped) return {...n,...selected};
      const priority=byImpact.has(n.id)?"first":"additional";
      return {...n,...selected,priority,matchedFeature:priority==="first"?selected.features.at(-1):null};
    })];
  if (scoped) {
    const order=["change-target","first","additional"];
    records.sort((a,b)=>order.indexOf(a.priority)-order.indexOf(b.priority));
  }
  return {change:normalized.change,signature:await hashCase(normalized),records,pathLimitReached,
    outside:normalized.nodes.filter((n)=>n.id!==target.id&&!byId.has(n.id)).map((n)=>n.title)};
}

export function evaluateCapsule(plan,data) {
  if (!plain(data)||data.format!=="nexus-results/v1"||data.caseSha256!==plan.signature||
      !Array.isArray(data.results)||data.results.length>30)
    fail("Results don’t match this exact case. Use the checklist downloaded from this run.");
  const ids=new Set(plan.records.map((r)=>r.id));
  const chosen=new Map();
  for (const x of data.results) {
    if (!plain(x)||!ids.has(x.id)||chosen.has(x.id)||!["pass","fail","unknown"].includes(x.status)||
        (x.status!=="unknown"&&!txt(x.evidence,400))) fail("Invalid, duplicate, or unsupported result.");
    chosen.set(x.id,x);
  }
  const reviewed=plan.records.map((r)=>{
    const x=chosen.get(r.id);
    return {...r,status:x?.status??"unknown",evidence:x?.status!=="unknown"?x?.evidence?.trim()??"":""};
  });
  const summary={pass:0,fail:0,unknown:0};
  for (const r of reviewed) summary[r.status]++;
  return {reviewed,summary,coverage:summary.fail?"issues-found":summary.unknown||plan.pathLimitReached?"incomplete":"recorded-tests-passed"};
}
