/**
 * Build-time list of the open-source software bundled into the web app (licenses.txt). MIT, BSD, Apache and the
 * font licence ask that their notices travel with every copy; OpenSCAD (GPL) also asks for a pointer to its source.
 * The plugin collects every package from node_modules that ends up in the main bundle or a worker.
 */
import fs from "node:fs";
import path from "node:path";
import type { Plugin } from "vite";

export interface PackageNotice {
  name: string;
  version: string;
  license: string;
  url?: string;
  text?: string;
}

/** The package folder of a module id inside node_modules, or undefined for our own code. */
export function packageDir(id: string): string | undefined {
  const clean = id.replace(/\\/g, "/").replace(/[?#].*$/, "").replace(/^\0/, "");
  const i = clean.lastIndexOf("/node_modules/");
  if (i < 0) return undefined;
  const rest = clean.slice(i + "/node_modules/".length).split("/");
  const name = rest[0]?.startsWith("@") ? `${rest[0]}/${rest[1]}` : rest[0];
  return name ? clean.slice(0, i) + "/node_modules/" + name : undefined;
}

const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$|^ofl-1\.1/i;

export function readNotice(dir: string): PackageNotice | undefined {
  const pkgFile = path.join(dir, "package.json");
  if (!fs.existsSync(pkgFile)) return undefined;
  const pkg = JSON.parse(fs.readFileSync(pkgFile, "utf8")) as { name?: string; version?: string; license?: string | { type?: string }; repository?: string | { url?: string }; homepage?: string };
  if (!pkg.name || pkg.name.startsWith("@partailor/")) return undefined;
  const file = fs.readdirSync(dir).find((f) => LICENSE_FILE.test(f));
  const repo = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  const url = pkg.homepage ?? repo?.replace(/^git\+/, "").replace(/\.git$/, "");
  return {
    name: pkg.name,
    version: pkg.version ?? "",
    license: typeof pkg.license === "string" ? pkg.license : pkg.license?.type ?? "see text",
    ...(url ? { url } : {}),
    ...(file ? { text: fs.readFileSync(path.join(dir, file), "utf8").trim() } : {}),
  };
}

export function licensesText(notices: PackageNotice[], extra: PackageNotice[], source: string): string {
  const all = [...notices, ...extra].sort((a, b) => a.name.localeCompare(b.name));
  const head = [
    "Partailor - open-source licenses",
    "",
    `Partailor itself is free software under the GNU Affero General Public License v3.0 or later. Source: ${source}`,
    "It includes the following software, each under its own license:",
    "",
    ...all.map((n) => `- ${n.name} ${n.version} (${n.license})`),
    "",
  ];
  const body = all.flatMap((n) => [
    "=".repeat(78),
    `${n.name} ${n.version} - ${n.license}${n.url ? `\n${n.url}` : ""}`,
    "=".repeat(78),
    "",
    n.text ?? `Licensed under ${n.license}.`,
    "",
  ]);
  return [...head, ...body].join("\n");
}

/** Shared by the main build and the worker builds of one run. */
const seen = new Set<string>();

/** Collects packages; add it to the main plugins and the worker plugins. */
export function collectLicenses(): Plugin {
  return {
    name: "partailor-licenses-collect",
    apply: "build",
    generateBundle() {
      for (const id of this.getModuleIds()) {
        const dir = packageDir(id);
        if (dir) seen.add(dir);
      }
    },
  };
}

/** Writes licenses.txt after the main bundle; `extra` covers what is not an npm import (BOSL2). */
export function writeLicenses(extra: () => PackageNotice[], source: string): Plugin {
  let outDir = "dist";
  return {
    name: "partailor-licenses-write",
    apply: "build",
    configResolved: (c) => void (outDir = path.resolve(c.root, c.build.outDir)),
    closeBundle() {
      const notices = new Map<string, PackageNotice>();
      for (const dir of seen) {
        const n = readNotice(dir);
        if (n) notices.set(`${n.name}@${n.version}`, n);
      }
      fs.writeFileSync(path.join(outDir, "licenses.txt"), licensesText([...notices.values()], extra(), source));
    },
  };
}
