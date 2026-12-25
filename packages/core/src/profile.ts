/**
 * Tolerance profiles: how much clearance a given printer + material needs for
 * each kind of fit. Rendered into partailor_profile.scad for the OpenSCAD library.
 */

export const FITS = ["loose", "slide", "press"] as const;
export type Fit = (typeof FITS)[number];

export const MATERIALS = ["PLA", "PETG", "ABS/ASA", "TPU"] as const;
export type Material = (typeof MATERIALS)[number];

/** Kinds of screw hole the library knows (see screw_hole in partailor.scad). */
export const HOLE_TYPES = ["insert", "tap", "through"] as const;
export type HoleType = (typeof HOLE_TYPES)[number];

/**
 * Library hole diameters before calibration (mm), as in P2F_METRIC / P2F_WOOD of partailor.scad (a test keeps both
 * in step). insert = heat-set insert, tap = the screw cuts its own thread, through = the screw passes freely.
 * Wood screws: through = d + 0.5, tap = 0.75 d, no inserts.
 */
export const SCREW_HOLES: Record<string, Partial<Record<HoleType, number>>> = {
  M2: { through: 2.4, insert: 3.2, tap: 1.7 },
  "M2.5": { through: 2.9, insert: 3.6, tap: 2.1 },
  M3: { through: 3.4, insert: 4.0, tap: 2.6 },
  M4: { through: 4.5, insert: 5.6, tap: 3.4 },
  M5: { through: 5.5, insert: 6.4, tap: 4.3 },
  M6: { through: 6.6, insert: 8.0, tap: 5.1 },
  M8: { through: 9.0, insert: 10.0, tap: 6.8 },
  ...Object.fromEntries([3, 3.5, 4, 4.5, 5, 6].map((d) => [`wood${d}`, { through: d + 0.5, tap: d * 0.75 }])),
};

/** Nozzle diameters (mm) a profile can be for. */
export const NOZZLES = [0.2, 0.4, 0.6, 0.8] as const;
export type Nozzle = (typeof NOZZLES)[number];
export const DEFAULT_NOZZLE: Nozzle = 0.4;
export const isNozzle = (v: unknown): v is Nozzle => (NOZZLES as readonly unknown[]).includes(v);

/** Total clearances in mm (diameter for round features). Negative = interference. */
export type FitTable = Record<Fit, number>;

export interface FitProfile {
  id: string;
  printer: string;
  /** The built-in material; for an own one the material it behaves like. */
  material: Material;
  /** Name of the user's own material (materials.ts); absent for a built-in one. */
  ownMaterial?: string;
  /** Nozzle diameter (mm); absent means 0.4, as in every profile from before there was a choice. */
  nozzle?: Nozzle;
  /** Printed part into printed part. */
  printed: FitTable;
  /** Printed hole around a real object (rod, magnet, bearing). */
  external: FitTable;
  /** Printed thread on printed thread (nut on bolt, lid on jar); the printed table until calibrated. */
  thread?: FitTable;
  /** How much smaller printed holes come out than modelled (diameter, mm). */
  holeComp: number;
  /**
   * Calibrated screw holes: per type and size, mm added to the library's table diameter (SCREW_HOLES), replacing
   * the hole compensation. Sizes not tested use the average of the tested ones of that type.
   */
  holes?: Partial<Record<HoleType, Record<string, number>>>;
  /** ISO timestamps of the last calibration per test; absent = starting values. */
  calibratedAt: Partial<Record<CalibratedTest, string>>;
  /** What changed the clearances and when, oldest first (at most MAX_HISTORY entries). */
  history?: ProfileChange[];
  /** The values before the last entry of the history, to undo it. */
  before?: ProfileValues;
}

/** What a profile has learned: everything a calibration or an applied suggestion can change. */
export type ProfileValues = Pick<FitProfile, "printed" | "external" | "thread" | "holeComp" | "holes" | "calibratedAt">;

const valuesOf = (p: FitProfile): ProfileValues => ({
  printed: p.printed,
  external: p.external,
  ...(p.thread ? { thread: p.thread } : {}),
  holeComp: p.holeComp,
  ...(p.holes ? { holes: p.holes } : {}),
  calibratedAt: p.calibratedAt,
});

/** One step in a profile's life: a calibration, or a suggestion from print feedback that was applied. */
export interface ProfileChange {
  at: string;
  source: "calibration" | "feedback";
  changes: ClearanceChange[];
}

/** Tests whose date a profile keeps. */
export type CalibratedTest = "printed" | "external" | "thread" | "insert" | "screw";

export interface ClearanceChange {
  /** A fit of one table, the hole compensation, or a calibrated screw hole (`hole.insert.M3`). */
  what: `${"printed" | "external" | "thread"}.${Fit}` | "holeComp" | `hole.${HoleType}.${string}`;
  from: number;
  to: number;
}

export const MAX_HISTORY = 30;

/** Clearances for printed threads: calibrated ones, or the printed fits until the thread test is done. */
export const threadFits = (p: FitProfile): FitTable => p.thread ?? p.printed;

/** The clearances that differ between two versions of a profile. */
export function clearanceChanges(prev: FitProfile, next: FitProfile): ClearanceChange[] {
  const out: ClearanceChange[] = [];
  const differ = (a: number, b: number) => Math.abs(a - b) > 1e-6;
  for (const table of ["printed", "external"] as const) {
    for (const fit of FITS) {
      if (differ(prev[table][fit], next[table][fit])) out.push({ what: `${table}.${fit}`, from: prev[table][fit], to: next[table][fit] });
    }
  }
  // Only a calibrated thread table counts; until then it follows the printed one.
  if (next.thread) {
    const before = threadFits(prev);
    for (const fit of FITS) {
      if (differ(before[fit], next.thread[fit])) out.push({ what: `thread.${fit}`, from: before[fit], to: next.thread[fit] });
    }
  }
  if (differ(prev.holeComp, next.holeComp)) out.push({ what: "holeComp", from: prev.holeComp, to: next.holeComp });
  for (const type of HOLE_TYPES) {
    for (const [size, to] of Object.entries(next.holes?.[type] ?? {})) {
      const from = holeDelta(prev, type, size);
      if (differ(from, to) || prev.holes?.[type]?.[size] === undefined) out.push({ what: `hole.${type}.${size}`, from, to });
    }
  }
  return out;
}

/** Records how `next` differs from `prev` in next's history; a step that changed nothing still counts for calibrations. */
export function withHistory(next: FitProfile, prev: FitProfile, source: ProfileChange["source"], now = new Date()): FitProfile {
  const changes = clearanceChanges(prev, next);
  if (changes.length === 0 && source === "feedback") return next;
  const history = [...(prev.history ?? []), { at: now.toISOString(), source, changes }].slice(-MAX_HISTORY);
  return { ...next, history, before: valuesOf(prev) };
}

/** The profile without its last change; undefined when that is not known (nothing changed, or already undone). */
export function undoLastChange(p: FitProfile): FitProfile | undefined {
  if (!p.before) return undefined;
  const history = (p.history ?? []).slice(0, -1);
  return {
    id: p.id,
    printer: p.printer,
    material: p.material,
    ...(p.ownMaterial === undefined ? {} : { ownMaterial: p.ownMaterial }),
    ...(p.nozzle === undefined ? {} : { nozzle: p.nozzle }),
    ...p.before,
    ...(history.length ? { history } : {}),
  };
}

export type CalibrationState = "none" | "partial" | "full";

export function calibrationState(p: FitProfile): CalibrationState {
  const n = [p.calibratedAt.printed, p.calibratedAt.external].filter(Boolean).length;
  return n === 0 ? "none" : n === 1 ? "partial" : "full";
}

export const DEFAULT_PRINTER = "Bambu Lab P2S";
export const MAX_PRINTER_NAME = 60;

/** Printers offered in the picker; any other name can be typed in. Each printer gets its own profiles. */
export const PRINTER_GROUPS: { brand: string; models: string[] }[] = [
  { brand: "Bambu Lab", models: ["P2S", "P1S", "P1P", "X1 Carbon", "X1E", "A1", "A1 mini", "H2D", "H2S"] },
  { brand: "Prusa", models: ["Core One", "MK4S", "MK4", "MINI+", "XL"] },
  { brand: "Creality", models: ["K2 Plus", "K1C", "K1 Max", "Ender-3 V3", "Ender-3 V3 SE"] },
  { brand: "Elegoo", models: ["Centauri Carbon", "Neptune 4 Pro"] },
  { brand: "Anycubic", models: ["Kobra S1", "Kobra 3"] },
  { brand: "Voron", models: ["2.4", "Trident", "0.2"] },
];
export const PRINTERS = PRINTER_GROUPS.flatMap((g) => g.models.map((m) => `${g.brand} ${m}`));

/** A printer name as typed by the user: trimmed, single spaces, at most MAX_PRINTER_NAME characters. */
export function cleanPrinterName(name: string): string {
  return name.replace(/\s+/g, " ").trim().slice(0, MAX_PRINTER_NAME);
}

/**
 * Uncalibrated starting values for FDM printers with a 0.4 mm nozzle, collected from common community
 * recommendations (mostly for Bambu Lab printers; current printers from other makers land close to them).
 * They are the same for every printer and a starting point only; the calibration print replaces them.
 */
const STARTING_VALUES: Record<Material, Pick<FitProfile, "printed" | "external" | "holeComp">> = {
  PLA: { printed: { loose: 0.5, slide: 0.3, press: 0.05 }, external: { loose: 0.5, slide: 0.25, press: 0.05 }, holeComp: 0.15 },
  PETG: { printed: { loose: 0.6, slide: 0.4, press: 0.1 }, external: { loose: 0.55, slide: 0.3, press: 0.1 }, holeComp: 0.2 },
  "ABS/ASA": { printed: { loose: 0.5, slide: 0.3, press: 0.05 }, external: { loose: 0.5, slide: 0.25, press: 0.0 }, holeComp: 0.2 },
  TPU: { printed: { loose: 0.6, slide: 0.4, press: 0.0 }, external: { loose: 0.4, slide: 0.2, press: -0.2 }, holeComp: 0.2 },
};

export const nozzleOf = (p: Pick<FitProfile, "nozzle">): Nozzle => p.nozzle ?? DEFAULT_NOZZLE;

export function defaultProfile(material: Material, printer = DEFAULT_PRINTER, nozzle = DEFAULT_NOZZLE): FitProfile {
  const v = STARTING_VALUES[material];
  return {
    id: profileId(printer, material, nozzle),
    printer,
    material,
    ...(nozzle === DEFAULT_NOZZLE ? {} : { nozzle }),
    printed: { ...v.printed },
    external: { ...v.external },
    holeComp: v.holeComp,
    calibratedAt: {},
  };
}

/** FNV-1a: the same name gets the same code on every device. */
function nameCode(name: string): string {
  let hash = 0x811c9dc5;
  for (const c of name) hash = Math.imul(hash ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  return hash.toString(36);
}

/** Own materials add a short code from their name: different names can look alike in an id. */
export function profileId(printer: string, material: Material, nozzle = DEFAULT_NOZZLE, ownMaterial?: string): string {
  const own = ownMaterial?.replace(/\s+/g, " ").trim().toLowerCase();
  return `${printer}::${own === undefined ? material : `${own}-${nameCode(own)}`}${nozzle === DEFAULT_NOZZLE ? "" : `::${nozzle}`}`.toLowerCase().replace(/[^a-z0-9:]+/g, "-");
}

/** Whether two names mean the same own material: capitals and spaces do not count. Two missing names are the same, too. */
export function sameMaterialName(a: string | undefined, b: string | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  const key = (name: string) => name.replace(/\s+/g, " ").trim().toLowerCase();
  return key(a) === key(b);
}

/** The material's name as the user knows it: the own one, or the built-in one. */
export const materialName = (p: Pick<FitProfile, "material" | "ownMaterial">): string => p.ownMaterial ?? p.material;

/** Whether two names mean the same printer: spelling in capitals and spaces does not count. */
export function samePrinter(a: string, b: string): boolean {
  return a === b || cleanPrinterName(a).toLowerCase() === cleanPrinterName(b).toLowerCase();
}

/**
 * The saved profile of a printer, material and nozzle. Looked up by name, not by id: ids drop everything but a-z and 0-9, so
 * different names can share one, and a renamed printer keeps the ids its ratings refer to. An own material is found by
 * its name alone, and its profile then says it behaves like `material`, whatever it did when it was saved.
 */
export function findProfile(profiles: readonly FitProfile[], printer: string, material: Material, nozzle = DEFAULT_NOZZLE, ownMaterial?: string): FitProfile | undefined {
  const mine = profiles.filter(
    (p) => sameMaterialName(p.ownMaterial, ownMaterial) && (ownMaterial !== undefined || p.material === material) && nozzleOf(p) === nozzle && samePrinter(p.printer, printer),
  );
  const found = mine.find((p) => p.printer === printer) ?? mine[0];
  return found && found.material !== material ? { ...found, material } : found;
}

/** The nozzle to expect in a printer: 0.4 mm, unless its saved profiles are all for one other nozzle. */
export function usualNozzle(profiles: readonly FitProfile[], printer: string): Nozzle {
  const all = new Set(profiles.filter((p) => samePrinter(p.printer, printer)).map(nozzleOf));
  return all.size === 1 ? [...all][0]! : DEFAULT_NOZZLE;
}

/**
 * Id for a new profile: the plain one, or with a short code from the name when another printer already uses that. A
 * renamed own material keeps its id, so a new one with the old name is numbered.
 */
export function freeProfileId(profiles: readonly FitProfile[], printer: string, material: Material, nozzle = DEFAULT_NOZZLE, ownMaterial?: string): string {
  const id = freePrinterId(profiles, printer, material, nozzle, ownMaterial);
  const taken = (candidate: string) => profiles.some((p) => p.id === candidate && !sameMaterialName(p.ownMaterial, ownMaterial));
  if (!taken(id)) return id;
  let n = 2;
  while (taken(`${id}-${n}`)) n++;
  return `${id}-${n}`;
}

function freePrinterId(profiles: readonly FitProfile[], printer: string, material: Material, nozzle: Nozzle, ownMaterial?: string): string {
  const plain = profileId(printer, material, nozzle, ownMaterial);
  if (!profiles.some((p) => p.id === plain && !samePrinter(p.printer, printer))) return plain;
  const cut = plain.lastIndexOf(profileId("", material, nozzle, ownMaterial));
  return `${plain.slice(0, cut)}-${nameCode(cleanPrinterName(printer).toLowerCase())}${plain.slice(cut)}`;
}

/** Changes when a part made with the profile would come out differently, or its rating belongs to another profile. */
export function clearanceFingerprint(p: FitProfile): string {
  const table = (t: FitTable) => FITS.map((f) => t[f]);
  const holes = HOLE_TYPES.map((type) => Object.entries(p.holes?.[type] ?? {}).sort(([a], [b]) => (a < b ? -1 : 1)));
  return JSON.stringify([p.id, table(p.printed), table(p.external), table(threadFits(p)), p.holeComp, holes]);
}

export function profileName(p: FitProfile): string {
  return `${p.printer} · ${materialName(p)}${p.nozzle ? ` · ${p.nozzle} mm` : ""}`;
}

/**
 * mm the library adds to a screw hole's table diameter: the calibrated value, the average of the calibrated sizes of
 * that type, or the hole compensation. Mirrors p2f_hole_delta in partailor.scad.
 */
export function holeDelta(p: FitProfile, type: HoleType, size: string): number {
  const tested = p.holes?.[type] ?? {};
  const own = tested[size];
  if (own !== undefined) return own;
  const all = Object.values(tested);
  return all.length ? all.reduce((a, b) => a + b, 0) / all.length : p.holeComp;
}

/** Modelled diameter of a screw hole with a profile (undefined for an unknown size or type). */
export function screwHoleDiameter(p: FitProfile, type: HoleType, size: string): number | undefined {
  const base = SCREW_HOLES[size]?.[type];
  return base === undefined ? undefined : base + holeDelta(p, type, size);
}

/** Throws if a profile is not internally consistent (loose > slide > press, sane ranges). */
export function validateProfile(p: FitProfile): void {
  for (const table of ["printed", "external", "thread"] as const) {
    const t = p[table];
    if (!t) continue;
    for (const fit of FITS) {
      const v = t[fit];
      if (!Number.isFinite(v) || v < -1 || v > 2) throw new Error(`${table}.${fit} must be between -1 and 2 mm, got ${v}`);
    }
    if (!(t.loose > t.slide && t.slide > t.press)) {
      throw new Error(`${table}: expected loose > slide > press, got ${t.loose} / ${t.slide} / ${t.press}`);
    }
  }
  if (!Number.isFinite(p.holeComp) || p.holeComp < -0.5 || p.holeComp > 1) throw new Error(`holeComp out of range: ${p.holeComp}`);
  for (const [type, sizes] of Object.entries(p.holes ?? {})) {
    if (!(HOLE_TYPES as readonly string[]).includes(type)) throw new Error(`holes: unknown type ${type}`);
    for (const [size, v] of Object.entries(sizes ?? {})) {
      if (SCREW_HOLES[size]?.[type as HoleType] === undefined) throw new Error(`holes.${type}: unknown size ${size}`);
      if (!Number.isFinite(v) || v < -1 || v > 1.5) throw new Error(`holes.${type}.${size} must be between -1 and 1.5 mm, got ${v}`);
    }
  }
}

/** Renders partailor_profile.scad for the OpenSCAD library. */
export function toProfileScad(p: FitProfile): string {
  validateProfile(p);
  const n = (v: number) => String(Number(v.toFixed(4)));
  const name = profileName(p).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const state = calibrationState(p);
  const when = (k: CalibratedTest) => p.calibratedAt[k] ?? "not calibrated";
  const holes = HOLE_TYPES.flatMap((type) => Object.entries(p.holes?.[type] ?? {}).map(([size, v]) => `["${type}", "${size}", ${n(v)}]`));
  const thread = threadFits(p);
  return [
    "// Partailor tolerance profile (generated, do not edit).",
    `// printed: ${when("printed")}, external: ${when("external")}, thread: ${when("thread")}, insert: ${when("insert")}, screw: ${when("screw")}`,
    `p2f_profile_name = "${name}";`,
    `p2f_calibrated = ${state === "full"};`,
    `p2f_material = "${p.material}";`,
    ...FITS.map((f) => `p2f_printed_${f} = ${n(p.printed[f])};`),
    ...FITS.map((f) => `p2f_external_${f} = ${n(p.external[f])};`),
    ...FITS.map((f) => `p2f_thread_${f} = ${n(thread[f])};`),
    `p2f_hole_comp = ${n(p.holeComp)};`,
    "// Calibrated screw holes: [type, size, mm added to the table diameter].",
    `p2f_hole_deltas = [${holes.join(", ")}];`,
    "",
  ].join("\n");
}
