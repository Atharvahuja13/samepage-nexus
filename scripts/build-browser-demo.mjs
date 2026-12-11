import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = join(root,"demo-browser");
const out = join(root,"dist","nexus-demo");
const engine = join(root,"node_modules","@relate","relate-wasm");
const vendor = join(out,"engine");
const meta = JSON.parse(await readFile(join(engine,"package.json"),"utf8"));
if (meta.version !== "1.6.0") throw new Error("Unexpected browser Relate package version.");
await rm(out,{ recursive: true, force: true });
await cp(source,out,{ recursive: true });
await mkdir(vendor,{ recursive: true });
for (const name of await readdir(engine)) {
  if (name === "snippets" || name.endsWith(".js") || name.endsWith(".wasm") || /^license/i.test(name)) {
    await cp(join(engine,name),join(vendor,name),{ recursive: true });
  }
}
await writeFile(join(out,"THIRD-PARTY.txt"), `@relate/relate-wasm ${meta.version} (${meta.license})\nhttps://github.com/relatedb/relate\n`);
for (const name of ["index.html","main.mjs","styles.css","engine/relate.js","engine/relate_bg.wasm"]) await readFile(join(out,name));
console.log("Built static browser demo: dist/nexus-demo (Relate WASM " + meta.version + ")");
