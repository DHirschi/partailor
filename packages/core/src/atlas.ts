/**
 * The tolerance atlas: calibrated clearances that users chose to share, per printer and material. Once enough
 * prints of the same printer and material are in, their medians replace the generic starting values, so new users
 * start closer to what their printer really needs.
 *
 * Entries arrive as a GitHub issue form (see .github/ISSUE_TEMPLATE/atlas.yml); after review a workflow adds them
 * to atlas/entries.json and regenerates atlasData.ts.
 */
import { ATLAS_ENTRIES } from "./atlasData.js";
import { cleanPrinterName, defaultProfile, FITS, MATERIALS, nozzleOf, profileId, validateProfile, type FitProfile, type FitTable, type Material, type Nozzle } from "./profile.js";

export interface AtlasEntry {
  printer: string;
  material: Material;
  /** Nozzle diameter in mm. */
  nozzle: number;
  printed?: FitTable;
  external?: FitTable;
  holeComp?: number;
  /** Month of the calibration, YYYY-MM (no exact dates: nothing personal). */
  month: string;
}

/** Entries needed before the atlas replaces the starting values for a printer and material. */
export const ATLAS_MIN = 3;
export const ATLAS_NOZZLE: Nozzle = 0.4;

const inRange = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

function table(input: unknown): FitTable | undefined {
  const t = input as FitTable;
  if (!t || typeof t !== "object" || !FITS.every((f) => inRange(t[f], -1, 2))) return undefined;
  if (!(t.loose > t.slide && t.slide > t.press)) return undefined;
  return { loose: t.loose, slide: t.slide, press: t.press };
}

/** A valid entry, or an error message. */
export function checkAtlasEntry(input: unknown): AtlasEntry | string {
  const e = input as Partial<AtlasEntry>;
  if (!e || typeof e !== "object") return "not an object";
  const printer = typeof e.printer === "string" ? cleanPrinterName(e.printer) : "";
  if (!printer) return "printer missing";
  if (!(MATERIALS as readonly string[]).includes(e.material as string)) return `material must be one of ${MATERIALS.join(", ")}`;
  if (!inRange(e.nozzle, 0.1, 2)) return "nozzle must be between 0.1 and 2 mm";
  if (typeof e.month !== "string" || !/^20\d\d-(0[1-9]|1[0-2])$/.test(e.month)) return "month must be YYYY-MM";
  const printed = e.printed === undefined ? undefined : table(e.printed);
  const external = e.external === undefined ? undefined : table(e.external);
  if (e.printed !== undefined && !printed) return "printed: three clearances with loose > slide > press, between -1 and 2 mm";
  if (e.external !== undefined && !external) return "external: three clearances with loose > slide > press, between -1 and 2 mm";
  if (!printed && !external) return "no calibrated values";
  if (e.holeComp !== undefined && (!external || !inRange(e.holeComp, -0.5, 1))) return "hole compensation needs the external test and must be between -0.5 and 1 mm";
  return {
    printer,
    material: e.material as Material,
    nozzle: e.nozzle,
    ...(printed ? { printed } : {}),
    ...(external ? { external } : {}),
    ...(e.holeComp !== undefined ? { holeComp: e.holeComp } : {}),
    month: e.month,
  };
}

/** What a calibrated profile can share: only the calibrated tests, and only the month. Own materials stay out: the atlas compares built-in ones. */
export function atlasEntryFromProfile(p: FitProfile): AtlasEntry | undefined {
  const at = p.calibratedAt.external ?? p.calibratedAt.printed;
  if (!at || p.ownMaterial !== undefined) return undefined;
  return {
    printer: p.printer,
    material: p.material,
    nozzle: nozzleOf(p),
    ...(p.calibratedAt.printed ? { printed: { ...p.printed } } : {}),
    ...(p.calibratedAt.external ? { external: { ...p.external }, holeComp: p.holeComp } : {}),
    month: at.slice(0, 7),
  };
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2) * 1000) / 1000;
};

/** Lowest and highest shared value of one fit, mm. */
export interface AtlasRange {
  min: number;
  max: number;
}

export interface AtlasStart {
  printed?: FitTable;
  external?: FitTable;
  holeComp?: number;
  /** Entries behind the values (the larger of the two tests). */
  count: number;
  /** How far the shared slide clearances spread per test: other printers of the same model only give a start. */
  range?: { printed?: AtlasRange; external?: AtlasRange };
}

/** A spread of the slide clearance wider than this (mm) means the median says little about one printer. */
export const ATLAS_WIDE = 0.15;

/** True when the shared values spread so far that calibrating is clearly better than the median. */
export function atlasIsWide(start: AtlasStart): boolean {
  return Object.values(start.range ?? {}).some((r) => r && r.max - r.min > ATLAS_WIDE + 1e-9);
}

/** Medians of the shared clearances for a printer, material and nozzle, once ATLAS_MIN entries are in. */
export function atlasStart(entries: readonly AtlasEntry[], printer: string, material: Material, nozzle = ATLAS_NOZZLE): AtlasStart | undefined {
  const id = profileId(printer, material);
  const mine = entries.filter((e) => e.nozzle === nozzle && profileId(e.printer, e.material) === id);
  const pick = (k: "printed" | "external") => {
    const ts = mine.map((e) => e[k]).filter((t): t is FitTable => !!t);
    if (ts.length < ATLAS_MIN) return undefined;
    const t = { loose: median(ts.map((x) => x.loose)), slide: median(ts.map((x) => x.slide)), press: median(ts.map((x) => x.press)) };
    // Medians of ordered triples can tie; keep the order the library relies on.
    if (t.slide <= t.press) t.slide = t.press + 0.05;
    if (t.loose <= t.slide) t.loose = t.slide + 0.05;
    const slides = ts.map((x) => x.slide);
    return { table: t, n: ts.length, range: { min: Math.min(...slides), max: Math.max(...slides) } };
  };
  const printed = pick("printed");
  const external = pick("external");
  if (!printed && !external) return undefined;
  const comps = mine.filter((e) => e.external && e.holeComp !== undefined).map((e) => e.holeComp!);
  return {
    ...(printed ? { printed: printed.table } : {}),
    ...(external ? { external: external.table } : {}),
    ...(external && comps.length >= ATLAS_MIN ? { holeComp: median(comps) } : {}),
    count: Math.max(printed?.n ?? 0, external?.n ?? 0),
    range: { ...(printed ? { printed: printed.range } : {}), ...(external ? { external: external.range } : {}) },
  };
}

/** Applies atlas values to a starting profile; leaves it unchanged if they would make it invalid. */
export function withAtlas(p: FitProfile, start: AtlasStart | undefined): FitProfile {
  if (!start) return p;
  const next = { ...p, ...(start.printed ? { printed: start.printed } : {}), ...(start.external ? { external: start.external } : {}), ...(start.holeComp !== undefined ? { holeComp: start.holeComp } : {}) };
  try {
    validateProfile(next);
    return next;
  } catch {
    return p;
  }
}

// --- GitHub issue form -----------------------------------------------------------------------------------------

/** Field ids of .github/ISSUE_TEMPLATE/atlas.yml; the app prefills them through the URL. */
export const ATLAS_FIELDS = { printer: "printer", material: "material", nozzle: "nozzle", printed: "printed", external: "external", holeComp: "hole_comp", month: "month" } as const;
/** Labels of the same fields as the form renders them in the issue body ("### Label"). */
export const ATLAS_LABELS = {
  printer: "Printer",
  material: "Material",
  nozzle: "Nozzle (mm)",
  printed: "Printed into printed: loose / slide / press (mm)",
  external: "Around real objects: loose / slide / press (mm)",
  holeComp: "Hole compensation (mm)",
  month: "Month of calibration (YYYY-MM)",
} as const;

const triple = (t: FitTable | undefined) => (t ? `${t.loose} / ${t.slide} / ${t.press}` : "");

/** The new-issue URL with the form prefilled from an entry. */
export function atlasIssueUrl(repo: string, e: AtlasEntry): string {
  const q = new URLSearchParams({
    template: "atlas.yml",
    title: `Atlas: ${e.printer} · ${e.material}${e.nozzle === ATLAS_NOZZLE ? "" : ` · ${e.nozzle} mm`}`,
    [ATLAS_FIELDS.printer]: e.printer,
    [ATLAS_FIELDS.material]: e.material,
    [ATLAS_FIELDS.nozzle]: String(e.nozzle),
    [ATLAS_FIELDS.printed]: triple(e.printed),
    [ATLAS_FIELDS.external]: triple(e.external),
    [ATLAS_FIELDS.holeComp]: e.holeComp === undefined ? "" : String(e.holeComp),
    [ATLAS_FIELDS.month]: e.month,
  });
  return `${repo.replace(/\/$/, "")}/issues/new?${q}`;
}

/** Reads an entry back from the body GitHub renders for the form; empty answers show as "_No response_". */
export function parseAtlasIssue(raw: string): AtlasEntry | string {
  const body = `\n${raw.replace(/\r\n?/g, "\n")}\n`;
  const value = (label: string) => {
    const head = `\n### ${label}\n`;
    const start = body.indexOf(head);
    if (start < 0) return "";
    const rest = body.slice(start + head.length);
    const end = rest.indexOf("\n### ");
    const v = (end < 0 ? rest : rest.slice(0, end)).trim();
    return v === "_No response_" ? "" : v;
  };
  const num = (s: string) => (s === "" ? undefined : Number(s.replace(",", ".")));
  const parseTriple = (s: string) => {
    if (!s) return undefined;
    const parts = s.split("/").map((x) => Number(x.trim().replace(",", ".")));
    return parts.length === 3 ? { loose: parts[0]!, slide: parts[1]!, press: parts[2]! } : { loose: NaN, slide: NaN, press: NaN };
  };
  return checkAtlasEntry({
    printer: value(ATLAS_LABELS.printer),
    material: value(ATLAS_LABELS.material),
    nozzle: num(value(ATLAS_LABELS.nozzle)) ?? ATLAS_NOZZLE,
    printed: parseTriple(value(ATLAS_LABELS.printed)),
    external: parseTriple(value(ATLAS_LABELS.external)),
    holeComp: num(value(ATLAS_LABELS.holeComp)),
    month: value(ATLAS_LABELS.month),
  });
}

// --- Starting values -------------------------------------------------------------------------------------------

/** The profile a new printer and material starts with: atlas medians where enough prints are shared, else defaults. */
export function startingProfile(material: Material, printer?: string, entries: readonly AtlasEntry[] = ATLAS_ENTRIES): FitProfile {
  const p = defaultProfile(material, printer);
  return withAtlas(p, atlasStart(entries, p.printer, material));
}

/** Entries behind the starting values of a printer and material (0 when the generic defaults apply). */
export function atlasCount(printer: string, material: Material, entries: readonly AtlasEntry[] = ATLAS_ENTRIES): number {
  return atlasStart(entries, printer, material)?.count ?? 0;
}

/** The TypeScript module generated from atlas/entries.json. */
export function atlasDataModule(entries: readonly AtlasEntry[]): string {
  return [
    "// Generated from atlas/entries.json by scripts/atlas.ts. Do not edit by hand.",
    'import type { AtlasEntry } from "./atlas.js";',
    "",
    `export const ATLAS_ENTRIES: AtlasEntry[] = ${entries.length ? JSON.stringify(entries, null, 2) : "[]"};`,
    "",
  ].join("\n");
}
