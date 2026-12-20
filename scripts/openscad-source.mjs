#!/usr/bin/env node
// Collects the complete source of the OpenSCAD WebAssembly build that Partailor Online ships (npm package
// openscad-wasm-prebuilt), for the `openscad-source` workflow (GPL: the source of exactly what is passed on).
//
// The openscad-wasm build scripts clone OpenSCAD and most libraries from their default branch at build time, so
// the scripts alone do not pin the source. This pins every source the Makefile fetches:
// - a tag or branch the Makefile names (e.g. CGAL v6.0.1) as named;
// - otherwise the release tag of the version the shipped binary reports (`openscad --info`), if the project has one;
// - otherwise, and always for OpenSCAD itself, the last commit of the branch before the end of the day the binary
//   reports as its build (OpenSCAD's nightly version is the build date, e.g. 2025.01.19);
// - downloads (Boost, GMP, MPFR, fonts) as the very files the Makefile downloads.
//
// Usage: node scripts/openscad-source.mjs <openscad-wasm dir> <package dir> <out dir>
//   <package dir>: the unpacked npm package (contains dist/openscad.js)
//   <out dir>: gets one folder per source (without .git) and PINNED.txt; the caller packs it.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync, createWriteStream } from "node:fs";
import { join, resolve, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** Targets of the openscad-wasm Makefile that fetch something: `libs/x:` or `res/x:` with git clone or wget. */
export function parseMakefile(text) {
  const targets = [];
  const re = /^((?:libs|res)\/[\w.-]+):[^\n]*\n((?:\t[^\n]*\n?)+)/gm;
  for (const [, name, body] of text.matchAll(re)) {
    for (const line of body.split("\n")) {
      const clone = line.match(/git clone\b(.*)$/);
      if (clone) {
        const args = clone[1].replace(/\$\{SHALLOW\}/g, "").trim();
        const url = args.match(/(https?:\/\/\S+)/)?.[1];
        let branch = args.match(/--branch\s+(\S+)/)?.[1];
        if (/\$\{SINGLE_BRANCH_MAIN\}/.test(args)) branch = "main";
        else if (/\$\{SINGLE_BRANCH\}/.test(args)) branch = "master";
        if (url) targets.push({ name, kind: "git", url, branch: branch ?? null, recurse: /--recurse/.test(args) });
      }
      const wget = line.match(/wget\s+(https?:\/\/\S+)/);
      if (wget) targets.push({ name, kind: "file", url: wget[1] });
    }
  }
  return targets;
}

/** `openscad --info` lines ("Boost version: 1_87") as a map of lower-case library name to version. */
export function parseInfo(lines) {
  const out = {};
  for (const line of lines) {
    const m = line.match(/^(.+?) [Vv]ersion(?:, kernels)?: (\S+)/);
    if (m) out[m[1].trim().toLowerCase()] = m[2].replace(/,$/, "");
  }
  return out;
}

/** Tags a project may use for a version, most likely first. */
export function tagCandidates(version) {
  return [version, `v${version}`, `VER-${version.replace(/\./g, "-")}`, `R_${version.replace(/\./g, "_")}`];
}

/** End of the build day a nightly version like 2025.01.19 names, as an ISO time (UTC). */
export function cutoffFor(openscadVersion) {
  const m = openscadVersion.match(/^(\d{4})\.(\d{2})\.(\d{2})/);
  if (!m) throw new Error(`not a nightly version: ${openscadVersion}`);
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + 1));
  return d.toISOString();
}

const git = (args, opts = {}) => execFileSync("git", ["-c", "advice.detachedHead=false", ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts }).trim();

async function shippedInfo(packageDir) {
  const lines = [];
  const mod = await import(pathToFileURL(join(packageDir, "dist/openscad.js")).href);
  const create = mod.createOpenSCAD ?? mod.default;
  const inst = await create({ noInitialRun: true, print: (s) => lines.push(s), printErr: () => {} });
  const raw = inst.getInstance ? inst.getInstance() : inst;
  try { raw.callMain(["--info"]); } catch { /* exits after printing */ }
  return lines;
}

function pinGit(t, dir, info, cutoff) {
  const libName = basename(t.name);
  const reported = info[libName === "openscad" ? "openscad" : libName];
  let ref = null;
  let how;
  if (libName !== "openscad" && t.branch && !["main", "master"].includes(t.branch)) {
    ref = t.branch;
    how = "named in the Makefile";
  } else if (libName !== "openscad" && reported) {
    const tags = new Set(git(["ls-remote", "--tags", "--refs", t.url]).split("\n").map((l) => l.split("refs/tags/")[1]));
    ref = tagCandidates(reported).find((c) => tags.has(c)) ?? null;
    if (ref) how = `release tag of the reported version ${reported}`;
  }
  if (ref) {
    git(["clone", "--quiet", "--depth", "1", "--branch", ref, ...(t.recurse ? ["--recurse-submodules", "--shallow-submodules"] : []), t.url, dir]);
  } else {
    git(["clone", "--quiet", "--filter=blob:none", "--no-checkout", "--single-branch", ...(t.branch ? ["--branch", t.branch] : []), t.url, dir]);
    const sha = git(["-C", dir, "rev-list", "-1", `--before=${cutoff}`, "HEAD"]);
    if (!sha) throw new Error(`${t.name}: no commit before ${cutoff}`);
    git(["-C", dir, "checkout", "--quiet", sha]);
    if (t.recurse) git(["-C", dir, "submodule", "update", "--init", "--recursive", "--quiet"]);
    how = `last commit of ${t.branch ?? "the default branch"} before ${cutoff}`;
  }
  const sha = git(["-C", dir, "rev-parse", "HEAD"]);
  const subs = t.recurse ? git(["-C", dir, "submodule", "status", "--recursive"]) : "";
  rmGitDirs(dir);
  return { ref: ref ?? sha, sha, how, subs };
}

function rmGitDirs(dir) {
  const found = execFileSync("find", [dir, "-name", ".git"], { encoding: "utf8" }).split("\n").filter(Boolean);
  for (const p of found) rmSync(p, { recursive: true, force: true });
}

/** The official GNU mirror of a GMP or MPFR release file (gmplib.org often refuses automated downloads). */
export function gnuMirror(url) {
  const name = basename(new URL(url).pathname);
  const m = name.match(/^(gmp|mpfr)-[\d.]+\.tar\.\w+$/);
  return m ? `https://ftp.gnu.org/gnu/${m[1]}/${name}` : null;
}

/** Downloads with retries; falls back to the GNU mirror for GMP and MPFR. Returns the URL used. */
async function download(url, file) {
  let last;
  for (const u of [url, gnuMirror(url)].filter(Boolean)) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(u, { redirect: "follow", headers: { "user-agent": "curl/8" } });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
        return u;
      } catch (e) {
        last = `${u}: ${e.cause?.message ?? e.message}`;
        console.log(`  download failed (${attempt}/3): ${last}`);
        await new Promise((r) => setTimeout(r, 3000 * attempt));
      }
    }
  }
  throw new Error(last);
}

async function main([wasmDir, packageDir, outDir]) {
  if (!wasmDir || !packageDir || !outDir) throw new Error("usage: openscad-source.mjs <openscad-wasm dir> <package dir> <out dir>");
  const lines = await shippedInfo(resolve(packageDir));
  const info = parseInfo(lines);
  if (!info.openscad) throw new Error(`the shipped binary reported no OpenSCAD version:\n${lines.join("\n")}`);
  const cutoff = cutoffFor(info.openscad);
  const targets = parseMakefile(readFileSync(join(wasmDir, "Makefile"), "utf8"));
  mkdirSync(outDir, { recursive: true });
  const report = [
    `OpenSCAD as shipped reports version ${info.openscad}; its --info output:`,
    ...lines.map((l) => `  ${l}`),
    "",
    `Sources (as fetched by the openscad-wasm Makefile, pinned; build-date cutoff ${cutoff}):`,
  ];
  for (const t of targets) {
    const dir = join(outDir, t.name);
    if (t.kind === "git") {
      const p = pinGit(t, dir, info, cutoff);
      report.push(`- ${t.name}: ${t.url} @ ${p.sha} (${p.how})`);
      if (p.subs) report.push(...p.subs.split("\n").map((s) => `    submodule ${s.trim()}`));
    } else {
      mkdirSync(dir, { recursive: true });
      const file = join(dir, decodeURIComponent(basename(new URL(t.url).pathname)));
      const used = await download(t.url, file);
      report.push(`- ${t.name}: ${t.url} (the file itself${used === t.url ? "" : `, from the mirror ${used}`})`);
    }
    console.log(report[report.length - 1]);
  }
  report.push("", "Patches the build applies (fontconfig, glib, lib3mf) are in openscad-wasm/patches.");
  writeFileSync(join(outDir, "PINNED.txt"), report.join("\n") + "\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message ?? e); process.exit(1); });
}
