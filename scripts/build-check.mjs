import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const requiredFiles = ["README.md", "public/index.html", "public/app.js", "public/styles.css", "src/server.mjs", "src/graph/service.mjs"];
const missing = requiredFiles.filter((file) => !existsSync(path.join(root, file)));
if (missing.length) throw new Error(`Build input missing: ${missing.join(", ")}`);

function run(label, args) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label} failed with exit code ${result.status ?? "unknown"}.`);
}

run("JavaScript syntax check", [path.join(root, "scripts/typecheck.mjs")]);
await import(pathToFileURL(path.join(root, "src/server.mjs")));
run("Relate SDK compatibility check", [path.join(root, "scripts/verify-relate.mjs")]);
console.log("Build checks passed. This project is served directly by Node; no bundler output is required.");
