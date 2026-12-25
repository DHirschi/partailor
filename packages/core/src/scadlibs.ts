/**
 * The user's own OpenSCAD libraries: a single file (`include <threads.scad>`) or a folder of files
 * (`include <NopSCADlib/core.scad>`), there for every part. Kept in the library (server or browser) and in backups.
 */
import { strFromU8, unzipSync } from "fflate";
import { InputError } from "./library.js";

export interface ScadLib {
  /** File name for a single file, else the folder's name: what comes first in `include <…>`. */
  name: string;
  /** Text by path inside the folder; a single file under its own name. Licence files come along. */
  files: Record<string, string>;
  /** The AI may know its modules and use it. */
  ai: boolean;
  updatedAt?: string;
}

/** A library without its files' text, for lists. */
export interface ScadLibSummary extends Omit<ScadLib, "files"> {
  paths: string[];
  /** Characters of all files. */
  size: number;
}

export const MAX_SCAD_LIB_SIZE = 10_000_000;
export const MAX_SCAD_LIB_FILES = 1000;
export const MAX_SCAD_LIB_NAME = 60;
/** Larger .scad files in a part's zip are skipped (this also stops zip bombs). */
export const MAX_SCAD_BYTES = 2_000_000;

/** What Partailor itself puts there. */
const RESERVED = new Set(["bosl2", "partailor.scad", "partailor_profile.scad", "calibration.scad", "print2fit.scad", "print2fit_profile.scad", "input.scad"]);
const LICENCE = /^(licen[cs]e|copying|notice)(\.(md|txt))?$/i;
const isScad = (path: string) => /\.scad$/i.test(path);
export const isSingleFile = (name: string) => isScad(name);
/** Libraries are told apart without regard to case, as some file systems do. */
export const scadLibKey = (name: string) => name.trim().toLowerCase();
const lastPart = (path: string) => path.split("/").pop()!;
/** Files a library keeps: code and licences. */
export const isLibFile = (path: string) => isScad(path) || LICENCE.test(lastPart(path));

function cleanPath(path: string): string | undefined {
  const parts = path.replace(/\\/g, "/").split("/").filter((p) => p !== ".");
  // eslint-disable-next-line no-control-regex
  return parts.some((p) => !p || p === ".." || /[\u0000-\u001f<>]/.test(p)) ? undefined : parts.join("/");
}

export function checkScadLibName(input: unknown): string {
  const name = typeof input === "string" ? input.trim() : "";
  if (!name || name.length > MAX_SCAD_LIB_NAME || !/^[\p{L}\p{N}_][\p{L}\p{N} ._+-]*$/u.test(name)) throw new InputError("library: the name may have letters, digits, spaces and . _ - +");
  if (RESERVED.has(scadLibKey(name))) throw new InputError(`library: ${name} is a name Partailor uses itself`);
  return name;
}

/** Checks a library from the user, an API call or a backup. */
export function normalizeScadLib(input: unknown): ScadLib {
  const l = input as Partial<ScadLib> | null;
  if (!l || typeof l !== "object") throw new InputError("library: object required");
  const name = checkScadLibName(l.name);
  if (!l.files || typeof l.files !== "object" || Array.isArray(l.files)) throw new InputError("library: files required");
  const files = new Map<string, string>();
  let size = 0;
  for (const [raw, text] of Object.entries(l.files)) {
    const path = cleanPath(raw);
    if (!path || typeof text !== "string") throw new InputError(`library: bad file ${raw.slice(0, 80)}`);
    size += text.length;
    files.set(path, text);
  }
  if (![...files.keys()].some(isScad)) throw new InputError("library: no .scad file");
  if (isSingleFile(name) && (files.size !== 1 || !files.has(name))) throw new InputError("library: a name with .scad is for a single file of that name");
  if (size > MAX_SCAD_LIB_SIZE || files.size > MAX_SCAD_LIB_FILES) throw new InputError(`library: at most ${MAX_SCAD_LIB_SIZE / 1e6} MB and ${MAX_SCAD_LIB_FILES} files`);
  const updatedAt = typeof l.updatedAt === "string" && !Number.isNaN(Date.parse(l.updatedAt)) ? l.updatedAt : new Date().toISOString();
  return { name, files: Object.fromEntries(files), ai: l.ai === true, updatedAt };
}

export const scadLibSummary = ({ files, ...rest }: ScadLib): ScadLibSummary => ({ ...rest, paths: Object.keys(files), size: Object.values(files).reduce((n, t) => n + t.length, 0) });

/** The files as they lie next to partailor.scad. */
export function mountedFiles(libs: readonly ScadLib[]): Record<string, string> {
  return Object.fromEntries(libs.flatMap((l) => Object.entries(l.files).map(([path, text]) => [isSingleFile(l.name) ? l.name : `${l.name}/${path}`, text] as const)));
}

/** Folders to make, outermost first, so that `paths` can be written. */
export function foldersOf(paths: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const path of paths) {
    const parts = path.split("/");
    for (let i = 1; i < parts.length; i++) out.add(parts.slice(0, i).join("/"));
  }
  return [...out];
}

/** Code without its comments; line breaks and strings stay. */
const withoutComments = (code: string) => code.replace(/"(?:[^"\\]|\\.)*"|\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, (m) => (m[0] === '"' ? m : " "));

/** What code includes (or uses: then only modules and functions come), in order. */
export function scadIncludes(code: string): { use: boolean; path: string }[] {
  const text = withoutComments(code).replace(/"(?:[^"\\]|\\.)*"/g, '""');
  return [...text.matchAll(/\b(include|use)\s*<([^<>\n]+)>/g)].map((m) => ({ use: m[1] === "use", path: m[2]!.trim() }));
}

/** Paths in `include <…>` and `use <…>`. */
export const includedPaths = (code: string): string[] => scadIncludes(code).map((i) => i.path);

const topName = (path: string) => path.split("/")[0]!;

/** The libraries among `names` that code includes itself. */
export function namedLibs(code: string, names: Iterable<string>): string[] {
  const known = new Set(names);
  return [...new Set(includedPaths(code).map(topName))].filter((n) => known.has(n));
}

/** Loads the libraries code needs, also those they need themselves, and no others. */
export async function loadUsedLibs(code: string, names: readonly string[], load: (name: string) => ScadLib | undefined | Promise<ScadLib | undefined>): Promise<ScadLib[]> {
  const out: ScadLib[] = [];
  const queue = namedLibs(code, names);
  const seen = new Set(queue);
  for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
    const lib = await load(name);
    if (!lib) continue;
    out.push(lib);
    for (const next of Object.values(lib.files).flatMap((text) => namedLibs(text, names))) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return out;
}

/** The library `name` and all that use it, directly or through others: code including one of them depends on it. */
export function reachesLib(libs: readonly ScadLib[], name: string): Set<string> {
  const names = libs.map((l) => l.name);
  const uses = new Map(libs.map((l) => [l.name, new Set(Object.values(l.files).flatMap((text) => namedLibs(text, names)))]));
  const out = new Set([name]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [n, used] of uses) {
      if (out.has(n) || ![...used].some((u) => out.has(u))) continue;
      out.add(n);
      grew = true;
    }
  }
  return out;
}

export const isZip = (fileName: string, data: Uint8Array) => /\.zip$/i.test(fileName) || (data[0] === 0x50 && data[1] === 0x4b);

/** Text of a file that may be code; throws "not_text" for others. */
export function scadText(data: Uint8Array): string {
  const text = strFromU8(data).replace(/^\uFEFF/, "");
  if (text.includes("\u0000")) throw new Error("not_text");
  return text;
}

/** Unpacks code and licences of a zip, leaving out hidden files; throws "not_zip" or "lib_too_big". */
export function unzipScad(data: Uint8Array, wanted: (path: string) => boolean = () => true, maxTotal = Infinity): Record<string, string> {
  let total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        if (!isLibFile(f.name) || !cleanPath(f.name) || /(^|\/)(\.|__MACOSX\/)/.test(f.name) || (maxTotal === Infinity && f.originalSize > MAX_SCAD_BYTES) || !wanted(f.name)) return false;
        total += f.originalSize;
        return total <= maxTotal;
      },
    });
  } catch {
    throw new Error("not_zip");
  }
  if (total > maxTotal) throw new Error("lib_too_big");
  return Object.fromEntries(
    Object.entries(files).flatMap(([path, bytes]) => {
      const text = strFromU8(bytes).replace(/^\uFEFF/, "");
      return text.includes("\u0000") ? [] : [[cleanPath(path)!, text] as const];
    }),
  );
}

/** Reads a library to add: a .scad file, or a zip such as the ones GitHub makes. The name is a suggestion. */
export function readScadLib(fileName: string, data: Uint8Array): Pick<ScadLib, "name" | "files"> {
  if (!isZip(fileName, data)) {
    if (data.length > MAX_SCAD_LIB_SIZE) throw new Error("lib_too_big");
    const name = isScad(fileName) ? fileName : `${fileName}.scad`;
    return { name, files: { [name]: scadText(data) } };
  }
  let files = unzipScad(data, undefined, MAX_SCAD_LIB_SIZE);
  const scad = Object.keys(files).filter(isScad);
  if (!scad.length) throw new Error("no_scad");
  if (scad.length === 1) return { name: lastPart(scad[0]!), files: { [lastPart(scad[0]!)]: files[scad[0]!]! } };
  if (Object.keys(files).length > MAX_SCAD_LIB_FILES) throw new Error("lib_too_big");
  let folder = fileName.replace(/\.zip$/i, "");
  const top = topName(scad[0]!);
  if (Object.keys(files).every((p) => p.startsWith(`${top}/`))) {
    folder = top;
    files = Object.fromEntries(Object.entries(files).map(([p, text]) => [p.slice(top.length + 1), text]));
  }
  return { name: folder.replace(/[-_ ](master|main|v?\d+(\.\d+)+)$/i, ""), files };
}

export interface ScadDefinition {
  kind: "module" | "function";
  name: string;
  /** As written, on one line. */
  params: string;
}

/** Every module and function code defines. */
export function scadDefinitions(code: string): ScadDefinition[] {
  const text = withoutComments(code);
  const out: ScadDefinition[] = [];
  for (const m of text.matchAll(/\b(module|function)\s+([A-Za-z_$]\w*)\s*\(/g)) {
    const start = m.index + m[0].length;
    let depth = 1;
    let i = start;
    for (let quoted = false; i < text.length && depth; i++) {
      const c = text[i];
      if (quoted) {
        if (c === "\\") i++;
        else if (c === '"') quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === "(") depth++;
      else if (c === ")") depth--;
    }
    if (depth) continue;
    const params = text.slice(start, i - 1).replace(/\s+/g, " ").trim();
    out.push({ kind: m[1] as ScadDefinition["kind"], name: m[2]!, params });
  }
  return out;
}

/** What a file offers, a line each; names starting with _ are internal. */
export function scadSignatures(code: string): string[] {
  const lines = scadDefinitions(code)
    .filter((d) => !d.name.startsWith("_"))
    .map(({ kind, name, params }) => `${kind} ${name}(${params.length > 200 ? `${params.slice(0, 200)} …` : params})`);
  return [...new Set(lines)];
}

const MAX_PROMPT = 16_000;

/** What the AI learns about the libraries it may use: how to include them and what they offer. Empty without any. */
export function libsPrompt(libs: readonly ScadLib[]): string {
  const shared = libs.filter((l) => l.ai);
  if (!shared.length) return "";
  const share = Math.floor((MAX_PROMPT - 500) / shared.length);
  const sections = shared.map((l) => {
    const lines: string[] = [];
    let length = 0;
    let left = 0;
    for (const [path, text] of Object.entries(mountedFiles([l]))) {
      if (!isScad(path)) continue;
      const signatures = scadSignatures(text);
      for (const line of [`include <${path}>`, ...signatures.map((s) => `  ${s}`)]) {
        if (length + line.length > share - 60) left++;
        else {
          lines.push(line);
          length += line.length + 1;
        }
      }
    }
    if (left) lines.push(`(${left} more lines left out)`);
    return lines.join("\n");
  });
  return `## The user's own libraries
Installed next to partailor.scad. Use one when the request names it or it clearly fits; you see only its modules and
functions, not its code. For clearances partailor.scad stays the rule.
\`\`\`
${sections.join("\n\n")}
\`\`\`
`;
}

/** Parts found by id, sorted by name for a list. */
export const partsByName = (parts: ReadonlyMap<string, string>): { id: string; name: string }[] => [...parts].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
