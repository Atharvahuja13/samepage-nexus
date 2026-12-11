import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { RelateDb, initSync } from "@relate/relate-wasm";
import { PUBLIC_CASE } from "../demo-browser/public-case-input.mjs";
import { RELEASE_OUTCOMES } from "../demo-browser/public-case-outcomes.mjs";
import { compareOutcomes, runPublicCase } from "../demo-browser/public-case.mjs";

initSync({ module: readFileSync(new URL("../node_modules/@relate/relate-wasm/relate_bg.wasm", import.meta.url)) });
const run = (input) => {
  const db = new RelateDb();
  try { return runPublicCase(db, input); }
  finally { db.free(); }
};

test("NumPy as-of replay reconstructs six source-linked Relate paths before looking at outcomes", () => {
  const report = run();
  assert.equal(report.asOf, "2024-03-31");
  assert.equal(report.candidates.length, 4);
  assert.deepEqual(report.candidates.map((r) => r.state), Array(4).fill("blocked"));
  const paths = report.candidates.flatMap((r) => r.routes);
  assert.equal(paths.filter((r) => r.directBlock).length, 4);
  assert.deepEqual(paths.filter((r) => r.leadsToBlock).map((r) => r.packages), [
    ["scikit-learn", "SciPy", "NumPy"], ["Streamlit", "pandas", "NumPy"]
  ]);
  assert.ok(paths.flatMap((r) => r.evidence).every((r) => r.published <= report.asOf && r.url.startsWith("https://github.com/")));
  assert.equal(JSON.stringify(report).includes("1.37.0"), false);
  const verdict = compareOutcomes(report, RELEASE_OUTCOMES);
  assert.equal(verdict.matched, 4);
  assert.equal(verdict.documented, 4);
  assert.equal(compareOutcomes(report, RELEASE_OUTCOMES.slice(1)).unlabelled, 1);
});

test("missing direct proof is indirect review only; removing both routes cannot manufacture a match", () => {
  const changed = structuredClone(PUBLIC_CASE);
  changed.dependencies = changed.dependencies.filter((e) => e.from !== "streamlit" || e.to !== "numpy");
  assert.equal(run(changed).candidates.find((p) => p.id === "streamlit").state, "review-dependency");
  changed.dependencies = changed.dependencies.filter((e) => e.from !== "streamlit");
  const report = run(changed);
  assert.equal(report.candidates.find((p) => p.id === "streamlit").state, "no-known-block");
  assert.equal(compareOutcomes(report, RELEASE_OUTCOMES).matched, 3);
  changed.dependencies = structuredClone(PUBLIC_CASE.dependencies);
  changed.proposal = "1.26.4";
  assert.ok(run(changed).candidates.every((r) => r.state === "no-known-block"));
});

test("rejects look-ahead in source records, premature outcomes, and duplicate package and outcome labels", () => {
  const changed = structuredClone(PUBLIC_CASE);
  changed.dependencies[0].published = "2024-04-02";
  assert.throws(() => run(changed), /newer than the replay/);
  changed.dependencies = structuredClone(PUBLIC_CASE.dependencies);
  changed.packages.push(changed.packages[0]);
  assert.throws(() => run(changed), /Duplicate package/);
  let report = run();
  assert.throws(() => compareOutcomes(report, [{ ...RELEASE_OUTCOMES[0], published: report.asOf }]), /Invalid independent/);
  assert.throws(() => compareOutcomes(report, [RELEASE_OUTCOMES[0], RELEASE_OUTCOMES[0]]), /Invalid independent/);
});
