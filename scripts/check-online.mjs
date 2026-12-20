#!/usr/bin/env node
// Checks a Partailor Online build (apps/web/dist-static) before it is published:
// it must run from any folder (relative paths only), name itself "Partailor Online", bring BOSL2 along,
// and, with --strict, carry the operator's details instead of placeholders on the legal pages.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const dir = path.resolve(args.find((a) => !a.startsWith("--")) ?? "apps/web/dist-static");
const problems = [];
const warnings = [];
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");

if (!fs.existsSync(path.join(dir, "index.html"))) {
  console.error(`No build in ${dir}: run npm run build:static -w apps/web first.`);
  process.exit(1);
}
const html = read("index.html");
if (/(src|href)="\/(?!\/)/.test(html)) problems.push("index.html uses absolute paths; the site would only work at the domain root");
if (!html.includes("<title>Partailor Online</title>")) problems.push("index.html is not titled Partailor Online (built without VITE_STATIC=true?)");
const manifest = JSON.parse(read("manifest.webmanifest"));
if (manifest.name !== "Partailor Online") problems.push(`manifest name is "${manifest.name}"`);
if (!fs.existsSync(path.join(dir, "vendor/bosl2.json"))) problems.push("vendor/bosl2.json is missing");
if (!fs.existsSync(path.join(dir, "_headers"))) problems.push("_headers (security headers) is missing");
else if (!read("_headers").includes("Content-Security-Policy:")) problems.push("_headers has no Content-Security-Policy");
if (!fs.existsSync(path.join(dir, "sw.js"))) problems.push("sw.js (offline support) is missing");

const info = fs.existsSync(path.join(dir, "build.json")) ? JSON.parse(read("build.json")) : undefined;
if (!info) problems.push("build.json is missing");
else if (info.legalMissing.length) (strict ? problems : warnings).push(`legal pages show placeholders, not set: ${info.legalMissing.join(", ")}`);

const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
console.log(`Partailor Online build in ${dir}: ${(size(dir) / 1e6).toFixed(1)} MB, commit ${info?.commit ?? "unknown"}, analytics ${info?.analytics ? "on" : "off"}`);
for (const w of warnings) console.log(`⚠ ${w}`);
for (const p of problems) console.log(`✕ ${p}`);
if (problems.length) process.exit(1);
console.log("✓ ready to publish" + (warnings.length ? " once the warnings are fixed" : ""));
