import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const root = resolve(fileURLToPath(new URL("../dist/nexus-demo/",import.meta.url)));
const mime = { ".html":"text/html", ".css":"text/css", ".mjs":"text/javascript", ".js":"text/javascript", ".wasm":"application/wasm", ".txt":"text/plain" };
const server = createServer(async(req,res)=>{
  const path = new URL(req.url,"http://localhost").pathname;
  const entry = resolve(join(root,path === "/" ? "index.html" : path.replace(/^\//,"")));
  if (!entry.startsWith(root + sep)) { res.writeHead(403).end();return; }
  try {
    const data = await readFile(entry);
    res.writeHead(200,{"Content-Type":mime[extname(entry)]??"application/octet-stream"}).end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise((ok,error) => {server.once("error",error);server.listen(0,"127.0.0.1",ok);});
const origin = "http://127.0.0.1:" + server.address().port;
const portable = process.env.NEXUS_PORTABLE === "1";
const url = portable ? new URL("../dist/SamePage Nexus - Offline Review Lab.html", import.meta.url).href : origin;
if (portable) await new Promise((ok)=>server.close(ok));
let browser;
try {
  browser = await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH || undefined,
    headless:true,
    args:["--disable-dev-shm-usage"]
  });
  for (const width of [1280,390]) {
    const page = await browser.newPage({viewport:{width,height:900},acceptDownloads:true});
    const errors=[], blocked=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route => {
      const target=route.request().url();
      if (portable ? target === url : target.startsWith(origin+"/")) return route.continue();
      blocked.push(target);
      return route.abort();
    });
    await page.goto(url);
    await page.locator("#runtime[data-live=true]").waitFor();
    await page.getByRole("button",{name:"Trace impact"}).click();
    assert.equal(await page.locator("#results .badge[data-state=rework]").count(),2);
    assert.equal(await page.locator("#results .badge[data-state=review]").count(),1);
    assert.equal(await page.locator("#results .badge[data-state=connected]").count(),1);
    assert.equal(await page.locator("#results .badge[data-state=unrelated]").count(),2);
    await page.getByText("Compare the same case without graph evidence",{exact:true}).click();
    assert.equal(await page.locator("#baselines tr").count(),3);
    await page.getByRole("button",{name:"Apply this revision"}).click();
    assert.match(await page.locator("#current").innerText(),/V2 · Required/);
    await page.getByRole("button",{name:"Try acknowledging the old revision"}).click();
    assert.match(await page.locator("#review-status").innerText(),/Refused: Revision 1 is not the active revision 2/);
    await page.locator("#reviews").getByRole("button",{name:"Acknowledge this revision",exact:true}).click();
    assert.match(await page.locator("#review-status").innerText(),/Maya acknowledged revision 2/);
    const [download] = await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Save proof JSON"}).click()]);
    const actual = JSON.parse(await readFile(await download.path(),"utf8"));
    assert.equal(actual.receipts.length,1);
    assert.equal(actual.receipts[0].version,2);
    assert.equal(actual.receipts[0].owner,"Maya");
    assert.equal(actual.steps.filter(s=>s.kind==="stale refused").length,1);
    const proofFile = await download.path();
    const fresh = await browser.newPage({viewport:{width,height:900}});
    try {
      await fresh.route("**/*",route => {
        const target=route.request().url();
        if (portable ? target === url : target.startsWith(origin+"/")) return route.continue();
        blocked.push(target);
        return route.abort();
      });
      await fresh.goto(url);
      await fresh.locator("#runtime[data-live=true]").waitFor();
      await fresh.locator("#replay-file").setInputFiles(proofFile);
      await fresh.getByText(/Replay matched in a fresh Relate graph/).waitFor();
      assert.match(await fresh.locator("#replay-status").innerText(),/revision 2, 4 actions, 1 owner receipts/);
      assert.match(await fresh.locator("#current").innerText(),/V1 · Optional/);
      actual.receipts[0].owner = "Daniel";
      await fresh.locator("#replay-file").setInputFiles({
        name: "altered-proof.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(actual))
      });
      await fresh.getByText(/Replay refused: Saved receipts do not match/).waitFor();
      assert.match(await fresh.locator("#current").innerText(),/V1 · Optional/);
    } finally { await fresh.close(); }

    assert.equal(await page.locator("#public-outcome-button").isDisabled(),true);
    await page.getByRole("link",{name:/replay a real project/}).click();
    await page.getByRole("button",{name:"Trace the March 31 snapshot"}).click();
    await page.getByText(/4 pinned versions conflict. 2 additional dependency paths/).waitFor();
    assert.equal(await page.locator("#public-results article").count(),4);
    assert.equal(await page.locator("#public-outcomes article").count(),0);
    const streamlit = page.locator("#public-results article").filter({hasText:"Streamlit 1.32.2"});
    await streamlit.getByText("Additional dependency path",{exact:true}).click();
    assert.match(await streamlit.locator(".path").last().innerText(),/NumPy → pandas → Streamlit/);
    await page.getByRole("button",{name:"Reveal later releases"}).click();
    await page.getByText(/4 of 4 selected, documented releases/).waitFor();
    assert.equal(await page.locator("#public-outcomes article").count(),4);
    assert.equal(await page.locator("#public-outcomes").getByRole("link",{name:/maintainer release/}).count(),4);
    assert.match(await page.locator("#current").innerText(),/V2 · Required/);

    assert.equal(await page.locator("#wheel-outcome").isDisabled(),true);
    await page.getByRole("button",{name:"Run the metadata trace",exact:true}).click();
    await page.getByText(/12 of 16 imports/).waitFor();
    assert.equal(await page.locator("#wheel-cases details").count(),0);
    await page.getByRole("button",{name:"Reveal import test results",exact:true}).click();
    await page.getByText(/11 of 12 failed imports/).waitFor();
    await page.getByText("patsy 0.5.6 · Failed with NumPy 2.0",{exact:true}).click();
    await page.getByText(/Nexus did not prioritize/).waitFor();
    assert.equal(await page.locator("#wheel-cases details").count(),16);
    await page.getByText("12 caught · 0 missed · 1 flagged but imported · 3 passed without a flag",{exact:true}).waitFor();
    assert.match(await page.locator("#current").innerText(),/V2 · Required/);

    assert.equal(await page.locator("#closure-results-trigger").isDisabled(),true);
    await page.getByRole("button",{name:"Trace the single-package repair",exact:true}).click();
    await page.getByText("patsy → pandas → numpy",{exact:true}).waitFor();
    assert.equal(await page.locator("#closure-results article").count(),0);
    await page.getByRole("button",{name:"Reveal the measured retest",exact:true}).click();
    await page.getByText(/3 imports recovered and 2 linked imports still failed/).waitFor();
    assert.equal(await page.locator("#closure-results article").count(),6);

    await page.getByRole("button",{name:"Try the example case",exact:true}).click();
    await page.getByText(/3 records need a retest/).waitFor();
    await page.getByText("handoff → onboarding → template",{exact:true}).waitFor();
    const [check]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Save blank checklist",exact:true}).click()]);
    const caseSheet=JSON.parse(await readFile(await check.path(),"utf8"));
    assert.equal(caseSheet.results.length,3);
    caseSheet.results=[{id:"template",status:"pass",evidence:"Independent walkthrough completed."}];
    await page.locator("#capsule-results").setInputFiles({name:"results.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(caseSheet))});
    await page.getByText(/1 reported pass · 0 reported fail · 2 still need evidence/).waitFor();
    caseSheet.caseSha256="incorrect-case";
    await page.locator("#capsule-results").setInputFiles({name:"wrong-case.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(caseSheet))});
    await page.getByText(/Results don’t match this exact case/).waitFor();

    assert.equal(await page.locator("#workflow-reveal").isDisabled(),true);
    await page.getByRole("link",{name:/which workflows an HTTPX upgrade broke/}).click();
    await page.getByRole("button",{name:"Prioritize the HTTPX retests",exact:true}).click();
    await page.getByText(/6 of 10 checks prioritized/).waitFor();
    const routed=page.locator('[data-workflow-id="fastapi-testclient"]');
    await routed.getByText("Show call path and sources").click();
    assert.match(await routed.locator(".path").innerText(),/Starlette TestClient.*HTTPX Client/);
    assert.ok(await routed.getByRole("link",{name:/Source/}).count()>1);
    assert.equal(await page.locator("#workflow-scores").isVisible(),false);
    assert.equal(await page.getByText(/Observed failure:/).count(),0);
    await page.getByRole("button",{name:"Reveal measured workflow results",exact:true}).click();
    await page.getByText(/caught 6 of 6 failures.*warnings alone missed 2/).waitFor();
    assert.equal(await page.locator("#workflow-table tr").count(),3);
    assert.equal(await page.getByText(/Observed failure:/).count(),6);
    const [scoped]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Save this source map as a case",exact:true}).click()]);
    const map=JSON.parse(await readFile(await scoped.path(),"utf8"));
    assert.equal(map.format,"nexus-retest/v2");
    assert.equal(Object.hasOwn(map,"outcomes"),false);
    await page.locator("#capsule-case").setInputFiles(await scoped.path());
    await page.getByText(/22 records need a retest/).waitFor();
    const imported=page.locator("#capsule-output article").filter({hasText:"FastAPI · TestClient GET"});
    assert.match(await imported.innerText(),/Retest first · uses app/);
    const control=page.locator("#capsule-output article").filter({hasText:"FastAPI · in-process ASGI transport GET"});
    assert.match(await control.innerText(),/Additional check/);
    assert.match(await control.innerText(),/Needs evidence/);
    await page.locator("#capsule-case").setInputFiles({name:"invalid-case.json",mimeType:"application/json",buffer:Buffer.from("{}")});
    await page.getByText(/Use a v1 or v2 case/).waitFor();
    assert.equal(await page.locator("#capsule-checklist").isDisabled(),true);
    assert.equal(await page.locator("#capsule-output article").count(),0);
    await page.getByRole("link",{name:"Watch Nexus trace actual calls ↓"}).click();
    assert.equal(await page.locator("#observed-reveal").isDisabled(),true);
    await page.getByRole("button",{name:"Trace observed calls",exact:true}).click();
    await page.getByText(/6 of 10 checks prioritized/).filter({hasText:"Outcomes are separate"}).waitFor();
    assert.equal(await page.locator("#observed-scores").isVisible(),false);
    await page.getByRole("button",{name:"Reveal measured smoke runs",exact:true}).click();
    await page.getByText(/6 of 6 measured failures prioritized/).waitFor();
    await page.locator("#observed-case").selectOption("sklearn");
    assert.equal(await page.locator("#observed-reveal").isDisabled(),true);
    await page.getByRole("button",{name:"Trace observed calls",exact:true}).click();
    await page.getByText(/3 of 7 checks prioritized.*1 unclassified/).waitFor();
    await page.getByText("No watched call observed; not classified",{exact:true}).waitFor();
    await page.getByRole("button",{name:"Reveal measured smoke runs",exact:true}).click();
    await page.getByText(/3 of 3 measured failures prioritized/).waitFor();
    const aResult=page.locator("#observed-table tr", {hasText:"Old-version warnings"});
    assert.deepEqual(await aResult.locator("td").allTextContents(),["3","0","0"]);
    const [auto]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Save the generated case",exact:true}).click()]);
    const capture=JSON.parse(await readFile(await auto.path(),"utf8"));
    assert.equal(capture.format,"nexus-retest/v2");
    assert.equal(Object.hasOwn(capture,"outcomes"),false);
    await page.locator("#capsule-case").setInputFiles(await auto.path());
    await page.locator("#capsule-status").filter({hasText:/No path found in this case: Numeric scaling/}).waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    if (process.env.NEXUS_SCREENSHOT_DIRECTORY) await page.screenshot({path:join(process.env.NEXUS_SCREENSHOT_DIRECTORY,`nexus-review-${portable ? "offline-" : ""}${width}.png`),fullPage:true});
    console.log(`${portable ? "Offline file" : "Browser"} proof loop passed at ${width}px: exact revision receipt and replay, scoped and automatically captured comparisons, bound case re-import, no external requests or overflow.`);
    await page.close();
  }
} finally {
  await browser?.close();
  if (server.listening) await new Promise((ok)=>server.close(ok));
}
