// Downloads a pinned BOSL2 release and bundles its .scad files into one JSON
// file the browser loads into the OpenSCAD WASM filesystem (/libraries/BOSL2).
// BOSL2 is BSD-2-Clause licensed: https://github.com/BelfrySCAD/BOSL2
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BOSL2_TAG = "v2.0.791";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "apps/web/public/vendor");
const outFile = path.join(outDir, "bosl2.json");
const cacheDir = path.join(root, "node_modules/.cache/bosl2-" + BOSL2_TAG);

if (fs.existsSync(outFile)) {
  const existing = JSON.parse(fs.readFileSync(outFile, "utf8"));
  if (existing.version === BOSL2_TAG) process.exit(0);
}

if (!fs.existsSync(path.join(cacheDir, "std.scad"))) {
  fs.rmSync(cacheDir, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(cacheDir), { recursive: true });
  console.log(`[partailor] fetching BOSL2 ${BOSL2_TAG} …`);
  execFileSync(
    "git",
    ["-c", "advice.detachedHead=false", "clone", "--quiet", "--depth", "1", "--branch", BOSL2_TAG, "https://github.com/BelfrySCAD/BOSL2", cacheDir],
    { stdio: "inherit" },
  );
}

const files = {};
for (const name of fs.readdirSync(cacheDir).sort()) {
  if (name.endsWith(".scad")) files[name] = fs.readFileSync(path.join(cacheDir, name), "utf8");
}
const license = fs.readFileSync(path.join(cacheDir, "LICENSE"), "utf8");

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ version: BOSL2_TAG, license, files }));
console.log(`[partailor] BOSL2 ${BOSL2_TAG}: ${Object.keys(files).length} files → ${path.relative(root, outFile)}`);
