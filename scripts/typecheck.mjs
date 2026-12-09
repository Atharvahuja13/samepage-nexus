import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoots = ["src", "public", "scripts", "test"];
const files = [];

function collect(directory) {
  if (!statSync(directory, { throwIfNoEntry: false })) return;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (/\.(?:mjs|js)$/.test(entry.name)) files.push(file);
  }
}

for (const relative of sourceRoots) collect(path.join(root, relative));
if (files.length === 0) throw new Error("No JavaScript source files were found.");

let failed = false;
for (const file of files.sort()) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(`${path.relative(root, file)}\n${result.stderr || result.stdout}`);
  }
}
if (failed) process.exitCode = 1;
else console.log(`JavaScript syntax check passed for ${files.length} files. (This project is JavaScript; no TypeScript type system is configured.)`);
