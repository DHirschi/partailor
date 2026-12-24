/**
 * Sharing part code as files: the current slider values written into the code, a zip with the
 * Partailor library and fit profile for parts that include it (so OpenSCAD on a computer renders
 * them with the same clearances), and reading such a file or zip back.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { toScadLiteral, type Param, type ScadValue } from "./customizer.js";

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

/**
 * The part as a file to share: plain .scad, or a .zip with partailor.scad and the profile when the
 * code includes the library.
 */
export function shareFile(baseName: string, source: string, library: { lib: string; profile: string }): ShareFile {
  const scad = strToU8(source.endsWith("\n") ? source : `${source}\n`);
  if (!usesLibrary(source)) return { name: `${baseName}.scad`, data: scad, kind: "scad" };
  const zip = zipSync(
    {
      [`${baseName}.scad`]: scad,
      ...(/^\s*(include|use)\s*<\s*print2fit\.scad\s*>/m.test(source) ? { "print2fit.scad": strToU8(LEGACY_LIBRARY["print2fit.scad"]) } : {}),
      "partailor.scad": strToU8(library.lib),
      "partailor_profile.scad": strToU8(library.profile),
    },
    { level: 6 },
  );
  return { name: `${baseName}.zip`, data: zip, kind: "zip" };
}

const LIBRARY_FILES = new Set(["partailor.scad", "partailor_profile.scad", "calibration.scad", "print2fit.scad", "print2fit_profile.scad"]);

/** Larger .scad files in a zip are skipped (a part is a few kB; this also stops zip bombs). */
const MAX_SCAD_BYTES = 2_000_000;

export interface ImportedPart {
  /** File name without extension, as a starting name for the part. */
  name: string;
  code: string;
}

/** Reads a .scad file or a zip holding one; Partailor's own library files in a zip are skipped. */
export function readShareFile(fileName: string, data: Uint8Array): ImportedPart {
  const base = (f: string) => f.split("/").pop()!.replace(/\.(scad|zip)$/i, "");
  if (/\.zip$/i.test(fileName) || (data[0] === 0x50 && data[1] === 0x4b)) {
    let files: Record<string, Uint8Array>;
    try {
      // Only part files are unpacked: shared zips often carry large STLs and images.
      const wanted = (f: string) => /\.scad$/i.test(f) && !f.startsWith("__MACOSX/") && !LIBRARY_FILES.has(f.split("/").pop()!.toLowerCase());
      files = unzipSync(data, { filter: (f) => wanted(f.name) && f.originalSize <= MAX_SCAD_BYTES });
    } catch {
      throw new Error("not_zip");
    }
    const parts = Object.keys(files)
      .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
    if (parts.length === 0) throw new Error("no_scad");
    return { name: base(parts[0]!), code: strFromU8(files[parts[0]!]!) };
  }
  const code = strFromU8(data);
  if (code.includes("\u0000")) throw new Error("not_text");
  return { name: base(fileName), code };
}
