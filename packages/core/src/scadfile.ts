/**
 * Sharing part code as files: the current slider values written into the code, a zip with the
 * Partailor library and fit profile for parts that include it (so OpenSCAD on a computer renders
 * them with the same clearances), and reading such a file or zip back.
 */
import { strToU8, zipSync } from "fflate";
import { toScadLiteral, type Param, type ScadValue } from "./customizer.js";
import { includedPaths, isZip, mountedFiles, normalizeScadLib, scadLibKey, scadText, unzipScad, type ScadLib } from "./scadlibs.js";

/** Writes the given values as the parameters' defaults, keeping comments and slider annotations. */
export function applyValues(source: string, params: Param[], values: Record<string, ScadValue>): string {
  const lines = source.split("\n");
  for (const p of params) {
    const v = values[p.name];
    if (v === undefined) continue;
    const i = p.line - 1;
    const re = new RegExp(`^(\\s*${p.name.replace(/\$/g, "\\$")}\\s*=\\s*)((?:"(?:[^"\\\\]|\\\\.)*"|[^";])+?)(\\s*;.*)$`);
    lines[i] = (lines[i] ?? "").replace(re, (_m, head: string, _old: string, tail: string) => `${head}${toScadLiteral(v)}${tail}`);
  }
  return lines.join("\n");
}

/** The library under its name from before the rename, so older parts still render. Put next to partailor.scad. */
export const LEGACY_LIBRARY = { "print2fit.scad": "include <partailor.scad>\n" } as const;

const LIB_INCLUDE = /^\s*(include|use)\s*<\s*(partailor|print2fit)\.scad\s*>/m;

/** True when the code needs the Partailor library next to it. */
export function usesLibrary(source: string): boolean {
  return LIB_INCLUDE.test(source);
}

export interface ShareFile {
  name: string;
  data: Uint8Array;
  kind: "scad" | "zip";
}

/** Whether code written as `source` needs a file of this name next to it. */
const names = (source: string, file: string) => includedPaths(source).includes(file);

/**
 * The part as a file to share: plain .scad, or a .zip with what it includes: the user's own libraries (`own`, as
 * found by `loadUsedLibs`), and partailor.scad with the profile.
 */
export function shareFile(baseName: string, source: string, library: { lib: string; profile: string }, own: readonly ScadLib[] = []): ShareFile {
  const scad = strToU8(source.endsWith("\n") ? source : `${source}\n`);
  const ownFiles = mountedFiles(own);
  const texts = [source, ...Object.values(ownFiles)];
  const fits = texts.some(usesLibrary);
  if (!fits && !own.length) return { name: `${baseName}.scad`, data: scad, kind: "scad" };
  const taken = own.some((l) => scadLibKey(l.name) === scadLibKey(`${baseName}.scad`));
  const zip = zipSync(
    {
      [`${baseName}${taken ? "_part" : ""}.scad`]: scad,
      ...Object.fromEntries(Object.entries(ownFiles).map(([path, text]) => [path, strToU8(text)])),
      ...(texts.some((t) => names(t, "print2fit.scad")) ? { "print2fit.scad": strToU8(LEGACY_LIBRARY["print2fit.scad"]) } : {}),
      ...(fits ? { "partailor.scad": strToU8(library.lib), "partailor_profile.scad": strToU8(library.profile) } : {}),
    },
    { level: 6 },
  );
  return { name: `${baseName}.zip`, data: zip, kind: "zip" };
}

const LIBRARY_FILES = new Set(["partailor.scad", "partailor_profile.scad", "calibration.scad", "print2fit.scad", "print2fit_profile.scad"]);

export interface ImportedPart {
  /** File name without extension, as a starting name for the part. */
  name: string;
  code: string;
  /** Files of the zip the part includes, as libraries to offer. */
  libraries?: Pick<ScadLib, "name" | "files">[];
}

const folderOf = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);

/** The libraries of a zip that `main` needs, looked up next to it. */
function librariesOf(files: Record<string, string>, main: string): Pick<ScadLib, "name" | "files">[] {
  const dir = folderOf(main);
  const found = new Map<string, Pick<ScadLib, "name" | "files">>();
  const queue = includedPaths(files[main]!);
  for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
    const name = path.split("/")[0]!;
    if (found.has(name) || files[dir + path] === undefined || dir + path === main) continue;
    const inside = path === name ? { [name]: files[dir + name]! } : Object.fromEntries(Object.entries(files).flatMap(([p, text]) => (p.startsWith(`${dir}${name}/`) ? [[p.slice(dir.length + name.length + 1), text]] : [])));
    try {
      const lib = normalizeScadLib({ name, files: inside });
      found.set(name, { name: lib.name, files: lib.files });
      queue.push(...Object.values(inside).flatMap(includedPaths));
    } catch {
      /* e.g. a copy of BOSL2, which is there anyway */
    }
  }
  return [...found.values()];
}

/** Reads a .scad file or a zip holding one; Partailor's own library files in a zip are skipped. */
export function readShareFile(fileName: string, data: Uint8Array): ImportedPart {
  const base = (f: string) => f.split("/").pop()!.replace(/\.(scad|zip)$/i, "");
  if (!isZip(fileName, data)) return { name: base(fileName), code: scadText(data) };
  // Only code is unpacked: shared zips often carry large STLs and images.
  const files = unzipScad(data, (f) => !LIBRARY_FILES.has(f.split("/").pop()!.toLowerCase()));
  const parts = Object.keys(files)
    .filter((f) => /\.scad$/i.test(f))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  if (parts.length === 0) throw new Error("no_scad");
  // The part is what no other file includes.
  // An include counts from the file's own folder and, as for libraries beside a part, from the folder of the topmost file.
  const included = new Set(parts.flatMap((f) => includedPaths(files[f]!).flatMap((p) => [folderOf(f) + p, folderOf(parts[0]!) + p])));
  const main = parts.find((f) => !included.has(f)) ?? parts[0]!;
  const libraries = librariesOf(files, main);
  return { name: base(main), code: files[main]!, ...(libraries.length ? { libraries } : {}) };
}
