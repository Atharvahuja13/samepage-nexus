import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

const root = fileURLToPath(new URL("../dist/nexus-demo/", import.meta.url));
const [html, css, js, bytes, license] = await Promise.all([
  readFile(join(root, "index.html"), "utf8"),
  readFile(join(root, "styles.css"), "utf8"),
  readFile(join(root, "main.mjs"), "utf8"),
  readFile(join(root, "engine/relate_bg.wasm")),
  readFile(new URL("../demo-browser/RELATE-LICENSE.txt", import.meta.url), "utf8"),
]);
assert.equal(js.split("await init();").length, 2, "Expected one Relate bootstrap");
assert(!license.includes("-->") && !/<\/style/i.test(css));
const loader = `
const compressed = Uint8Array.from(atob(document.getElementById("nexus-wasm").textContent.trim()), c => c.charCodeAt(0));
const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
await init({ module_or_path: await new Response(stream).arrayBuffer() });`;
const bundled = await build({
  stdin: { contents: js.replace("await init();", loader)
    .replace("Refresh on a connection that can fetch the WASM asset.", "Open the downloaded file in a current version of Chrome or Edge."),
    resolveDir: root, sourcefile: "main.mjs" },
  platform: "browser", target: "es2022", bundle: true, format: "esm",
  minify: true, write: false, legalComments: "inline",
});
const jsText = bundled.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const payload = gzipSync(bytes, { level: 9 }).toString("base64");
const marker = `<!-- Relate 1.6.0 binary SHA-256: ${createHash("sha256").update(bytes).digest("hex")}
${license}
-->`;
const result = html.replace('<link rel="stylesheet" href="./styles.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="./main.mjs"></script>', "")
  .replace("</body>", () => `${marker}
<script id="nexus-wasm" type="application/octet-stream">${payload}</script>
<script type="module">${jsText}</script>
</body>`);
assert(result.includes('id="nexus-wasm"') && !result.includes('src="./main.mjs"'));
const out = new URL("../dist/SamePage Nexus - Offline Review Lab.html", import.meta.url);
await writeFile(out, result);
console.log(`Built a ${(Buffer.byteLength(result)/1024/1024).toFixed(2)} MiB offline review lab.`);
