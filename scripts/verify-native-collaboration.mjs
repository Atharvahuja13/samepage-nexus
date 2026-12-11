import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const original = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(process.env.NEXUS_PLAYWRIGHT_ROOT
  ? join(process.env.NEXUS_PLAYWRIGHT_ROOT, "package.json") : import.meta.url);
const { chromium } = require("playwright-core");
const fixtureRoot = mkdtempSync(join(tmpdir(), "samepage-nexus-browser-"));
let browser, server;
try {
  for (const directory of ["src","public"]) {
    cpSync(join(original, directory), join(fixtureRoot,directory), { recursive:true });
  }
  symlinkSync(join(original,"node_modules"),join(fixtureRoot,"node_modules"),"dir");
  const { startServer } = await import(pathToFileURL(join(fixtureRoot,"src","server.mjs")));
  server = await startServer({port:0});
  const origin = "http://127.0.0.1:" + server.address().port;
  const errors = [];
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:["--disable-dev-shm-usage"]});
  const width = Number(process.env.NEXUS_NATIVE_WIDTH || 1280);
  const owner = await browser.newPage({ viewport: { width, height:850 } });
  const reviewer = await browser.newPage({ viewport: { width, height:850 } });
  const openNav = async (page) => {
    if (await page.locator("#mobile-menu").isVisible()) await page.locator("#mobile-menu").click();
  };
  for (const page of [owner,reviewer]) {
    page.setDefaultTimeout(8000);
    page.on("pageerror", (error)=>errors.push(error.message));
    await page.route("**/*", (route)=>{
      if (route.request().url().startsWith(origin+"/")) return route.continue();
      errors.push("Unexpected request: "+route.request().url());
      return route.abort();
    });
    await page.goto(origin);
  }
  const password = "Local-Proof-Test-2802";
  async function register(page, name, code) {
    await page.locator("#auth-name").fill(name);
    await page.locator("#auth-password").fill(password);
    if (code) {
      await page.locator("#auth-join summary").click();
      await page.getByLabel("Invite code").fill(code);
      assert.match(await page.locator("#auth-submit").innerText(),/Join the workspace/);
    }
    await page.locator("#auth-submit").click();
    await page.locator("#app-shell").waitFor();
  }
  await register(owner,"Avery Release Lead");
  assert.equal(await owner.locator("#user-role").innerText(),"Workspace owner");
  await openNav(owner);
  await owner.locator("#invite-button").click();
  const code = await owner.locator(".invite-code").innerText();
  await owner.getByRole("button",{name:"Done",exact:true}).click();
  if (await owner.locator("#mobile-menu").isVisible()) await owner.getByRole("button",{name:"Close navigation",exact:true}).click();
  await register(reviewer,"Jordan Reviewer",code);
  assert.equal(await reviewer.locator("#user-role").innerText(),"Workspace member");
  // Create synthetic work in the browser-authenticated workspace.
  const reader = await reviewer.request.get(origin+"/api/state");
  const readerState = await reader.json();
  const proposed = await owner.request.post(origin+"/api/decisions",{data:{
    title:"Visibility test format", value:"Single fixed camera", evidenceText:"The test clip was recorded on a fixed camera.", reason:"Start with the existing clip."
  }});
  assert.equal(proposed.status(),201,await proposed.text());
  const decision = (await proposed.json()).decision;
  const task = await owner.request.post(origin+"/api/tasks",{data:{
    title:"Validate camera coverage", ownerPersonId:readerState.identity.personId, dependsOnDecisionId:decision.id,
    dueAt:"2026-12-18", evidenceText:"The second camera changes which positions we need to verify."
  }});
  assert.equal(task.status(),201,await task.text());
  const preview = await owner.request.post(origin+"/api/decision/ripple",{data:{
    decisionId:decision.id,proposedValue:"Two fixed cameras"
  }});
  assert.equal(preview.status(),200,await preview.text());
  const saved = await owner.request.post(origin+"/api/decision/change",{data:{
    decisionId:decision.id,value:"Two fixed cameras",previewToken:(await preview.json()).previewToken,
    reason:"The approved capture plan now includes a second viewing angle."
  }});
  assert.equal(saved.status(),200,await saved.text());
  await owner.reload();
  await openNav(owner);
  await owner.getByRole("button",{name:"Decision history",exact:true}).click();
  await owner.getByRole("button",{name:/Visibility test format/}).click();
  let summary=owner.locator(".revision-progress summary");
  await summary.waitFor();
  assert.match(await summary.innerText(),/0 of 1/);
  await summary.click();
  await owner.getByText("Jordan Reviewer · Waiting for review",{exact:true}).waitFor();
  await reviewer.reload();
  await reviewer.getByRole("button",{name:"Review",exact:true}).click();
  const dialog=reviewer.getByRole("dialog",{name:"Review decision impact",exact:true});
  await dialog.getByText("Validate camera coverage",{exact:true}).waitFor();
  await dialog.getByRole("button",{name:"Acknowledge v2",exact:true}).click();
  await dialog.waitFor({state:"hidden"});
  await owner.getByRole("button",{name:"Refresh reviews",exact:true}).click();
  await owner.getByText("1 of 1 owner reviews acknowledged for this version",{exact:true}).waitFor();
  await owner.locator(".revision-progress summary").click();
  await owner.getByText("Jordan Reviewer · Acknowledged",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  assert.ok(await owner.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth));
  if (process.env.NEXUS_NATIVE_SCREENSHOT) await owner.screenshot({path:process.env.NEXUS_NATIVE_SCREENSHOT,fullPage:true});
  console.log(`Two separate local browser accounts at ${width}px: join, review, acknowledge v2 and owner refresh passed; no external requests or viewport overflow.`);
} finally {
  await browser?.close();
  if (server?.listening) {
    server.closeAllConnections?.();
    await new Promise((resolve)=>server.close(resolve));
  }
  rmSync(fixtureRoot,{recursive:true,force:true});
}
