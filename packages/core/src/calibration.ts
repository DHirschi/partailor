/**
 * Calibration: turn "which hole did the peg fit in, and how" into clearances.
 *
 * The test piece has holes of diameter nominal + c for increasing c. The user
 * rates each hole. Because the holes only differ in size, the ratings must rise
 * monotonically: none → press → slide → loose.
 */
import { toScadLiteral } from "./customizer.js";
import type { FitProfile, FitTable, HoleType } from "./profile.js";
import { holeDelta, SCREW_HOLES, validateProfile, withHistory } from "./profile.js";

export type CalibrationKind = "printed" | "external" | "thread";

/** How the peg/object sits in a hole, from tight to loose. */
export const RATINGS = ["none", "press", "slide", "loose"] as const;
export type Rating = (typeof RATINGS)[number];

/** Hole clearances (mm, on the diameter) for each test. */
export const CALIBRATION_STEPS: Record<CalibrationKind, readonly number[]> = {
  printed: [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7],
  // Holes print undersize, so the external test starts below nominal.
  external: [-0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6],
  // Nuts on a printed bolt: threads need more room than a straight peg.
  thread: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8],
};

export const DEFAULT_NOMINAL: Record<CalibrationKind, number> = { printed: 8, external: 8, thread: 16 };

export interface CalibrationSetup {
  kind: CalibrationKind | HoleKind;
  /** Peg or reference object diameter in mm (for external: measured with calipers); thread: outside diameter of the bolt. */
  nominal: number;
  /** Hole tests: the rows of the plate. */
  rows?: HoleRow[];
}

/** -D arguments for calibration.scad. */
export function calibrationDefines(setup: CalibrationSetup): string[] {
  if (isHoleKind(setup.kind)) return holeTestDefines(setup.kind, setup.rows ?? DEFAULT_HOLE_ROWS[setup.kind]);
  if (!(setup.nominal >= 3 && setup.nominal <= 20)) throw new Error("nominal must be between 3 and 20 mm");
  return [
    "-D", `kind=${toScadLiteral(setup.kind)}`,
    "-D", `nominal=${toScadLiteral(setup.nominal)}`,
    "-D", `clearances=${toScadLiteral([...CALIBRATION_STEPS[setup.kind]])}`,
  ];
}

export type IssueCode =
  | "incomplete"
  | "not-monotonic"
  | "no-slide"
  | "no-estimate"
  | "estimated-press"
  | "estimated-loose"
  | "all-fit"
  | "none-fit"
  | "edge";

export interface CalibrationIssue {
  code: IssueCode;
  /** 1-based hole number (row number for hole tests), where relevant. */
  hole?: number;
  severity: "error" | "warning";
}

export interface CalibrationResult {
  /** Present when the ratings are usable. */
  fits?: FitTable;
  /** Only from the external test: how much undersize holes print. */
  holeComp?: number;
  issues: CalibrationIssue[];
}

const rank = (r: Rating) => RATINGS.indexOf(r);
const round = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Derives clearances from per-hole ratings (same order as the steps).
 *  - slide: the smallest clearance that still slides (least play that moves freely)
 *  - press: the middle of the press-rated holes (holds, but goes in)
 *  - loose: the smallest clearance that is loose
 * Missing categories are estimated and reported as warnings.
 */
export function evaluateCalibration(
  kind: CalibrationKind,
  ratings: readonly (Rating | undefined)[],
  steps: readonly number[] = CALIBRATION_STEPS[kind],
): CalibrationResult {
  const issues: CalibrationIssue[] = [];
  if (ratings.length !== steps.length || ratings.some((r) => r === undefined)) {
    return { issues: [{ code: "incomplete", severity: "error" }] };
  }
  const rated = ratings as Rating[];

  for (let i = 1; i < rated.length; i++) {
    if (rank(rated[i]!) < rank(rated[i - 1]!)) issues.push({ code: "not-monotonic", hole: i + 1, severity: "warning" });
  }

  const at = (r: Rating) => steps.filter((_, i) => rated[i] === r);
  const press = at("press");
  const slide = at("slide");
  const loose = at("loose");

  if (rated.every((r) => r === "none")) return { issues: [...issues, { code: "none-fit", severity: "error" }] };

  let slideV: number | undefined = slide[0];
  if (slideV === undefined) {
    if (press.length && loose.length) {
      slideV = (Math.max(...press) + loose[0]!) / 2;
    } else {
      return { issues: [...issues, { code: "no-estimate", severity: "error" }] };
    }
    issues.push({ code: "no-slide", severity: "warning" });
  }

  let pressV: number;
  if (press.length) {
    pressV = press[Math.floor((press.length - 1) / 2)]!;
  } else {
    pressV = slideV - 0.1;
    issues.push({ code: "estimated-press", severity: "warning" });
  }

  let looseV: number;
  if (loose.length) {
    looseV = loose[0]!;
  } else {
    looseV = slideV + 0.2;
    issues.push({ code: "estimated-loose", severity: "warning" });
  }

  // Keep loose > slide > press even with odd ratings.
  if (pressV >= slideV) pressV = slideV - 0.05;
  if (looseV <= slideV) looseV = slideV + 0.1;

  const result: CalibrationResult = {
    fits: { loose: round(looseV), slide: round(slideV), press: round(pressV) },
    issues,
  };

  if (kind === "external") {
    const first = rated.findIndex((r) => r !== "none");
    if (first === 0) issues.push({ code: "all-fit", severity: "warning" });
    // The first hole the object enters at all is about as big as the object:
    // the printer shrank a hole modelled that much larger.
    result.holeComp = round(Math.max(0, steps[first]!));
  }
  return result;
}

/** Applies a usable calibration result to a profile. */
export function applyCalibration(
  profile: FitProfile,
  kind: CalibrationKind,
  result: CalibrationResult,
  now = new Date(),
): FitProfile {
  if (!result.fits) throw new Error("Calibration result has no fits");
  const next: FitProfile = {
    ...profile,
    [kind]: { ...result.fits },
    ...(kind === "external" && result.holeComp !== undefined ? { holeComp: result.holeComp } : {}),
    calibratedAt: { ...profile.calibratedAt, [kind]: now.toISOString() },
  };
  validateProfile(next);
  return withHistory(next, profile, "calibration", now);
}

// ---- Screw hole tests ---------------------------------------------------------------------------------------
// A plate with one row of holes per screw size and type. Hole j of a row has the library's table diameter plus
// HOLE_OFFSETS[j] (raw, without hole compensation). The user picks the best hole of each row; its offset becomes
// the profile's value for that size and type.

/** "insert": heat-set inserts; "screw": screws that cut their own thread (tap) or pass freely (through). */
export type HoleKind = "insert" | "screw";
export const HOLE_KINDS: readonly HoleKind[] = ["insert", "screw"];
export const isHoleKind = (k: string): k is HoleKind => (HOLE_KINDS as readonly string[]).includes(k);

export interface HoleRow {
  type: HoleType;
  size: string;
}

export const HOLE_OFFSETS = [-0.1, 0, 0.1, 0.2, 0.3, 0.4, 0.5] as const;

/** Rows the user can choose per test, in plate order. */
export const HOLE_ROW_CHOICES: Record<HoleKind, readonly HoleRow[]> = {
  insert: ["M2", "M2.5", "M3", "M4", "M5"].map((size) => ({ type: "insert" as const, size })),
  screw: [
    ...["M2", "M2.5", "M3", "M4", "M5"].map((size) => ({ type: "tap" as const, size })),
    ...["wood3", "wood3.5", "wood4"].map((size) => ({ type: "tap" as const, size })),
    ...["M3", "M4", "M5"].map((size) => ({ type: "through" as const, size })),
  ],
};

export const DEFAULT_HOLE_ROWS: Record<HoleKind, HoleRow[]> = {
  insert: [{ type: "insert", size: "M3" }],
  screw: [{ type: "tap", size: "M3" }, { type: "through", size: "M3" }],
};

export const MAX_HOLE_ROWS = 6;

/** Typical heat-set insert length (mm), so the holes are deep enough. */
const INSERT_LENGTH: Record<string, number> = { M2: 4, "M2.5": 5.7, M3: 5.7, M4: 8.1, M5: 9.5 };

export const holeRowKey = (r: HoleRow) => `${r.type}.${r.size}`;

/** The chosen rows in plate order, without duplicates or rows the test does not offer. */
export function cleanHoleRows(kind: HoleKind, rows: readonly HoleRow[]): HoleRow[] {
  const want = new Set(rows.map(holeRowKey));
  return HOLE_ROW_CHOICES[kind].filter((r) => want.has(holeRowKey(r))).slice(0, MAX_HOLE_ROWS);
}

/** -D arguments for calibration.scad's hole plate: [table diameter] per row, the offsets and the plate thickness. */
export function holeTestDefines(kind: HoleKind, rows: readonly HoleRow[]): string[] {
  const clean = cleanHoleRows(kind, rows);
  if (clean.length === 0) throw new Error("choose at least one row");
  const thickness = kind === "insert" ? Math.max(6, ...clean.map((r) => (INSERT_LENGTH[r.size] ?? 6) + 1.5)) : 8;
  return [
    "-D", `kind=${toScadLiteral("holes")}`,
    "-D", `hole_rows=${toScadLiteral(clean.map((r) => SCREW_HOLES[r.size]![r.type]!))}`,
    "-D", `clearances=${toScadLiteral([...HOLE_OFFSETS])}`,
    "-D", `plate_thickness=${toScadLiteral(thickness)}`,
  ];
}

/** Per row: the 0-based index of the best hole, or null when the row was left out. */
export type HolePicks = (number | null | undefined)[];

export interface HoleTestResult {
  /** Rows with a pick and their new value (mm added to the table diameter). */
  values: { row: HoleRow; from: number; to: number }[];
  issues: CalibrationIssue[];
}

export function evaluateHoleTest(profile: FitProfile, rows: readonly HoleRow[], picks: HolePicks): HoleTestResult {
  const values: HoleTestResult["values"] = [];
  rows.forEach((row, i) => {
    const pick = picks[i];
    if (pick === null || pick === undefined || !(pick >= 0 && pick < HOLE_OFFSETS.length)) return;
    values.push({ row, from: round(holeDelta(profile, row.type, row.size)), to: HOLE_OFFSETS[pick]! });
  });
  const issues: CalibrationIssue[] = [];
  if (rows.some((_, i) => picks[i] === undefined)) issues.push({ code: "incomplete", severity: values.length ? "warning" : "error" });
  // The smallest or largest hole was best: the right size may lie beyond the plate.
  rows.forEach((_, i) => {
    if (picks[i] === 0 || picks[i] === HOLE_OFFSETS.length - 1) issues.push({ code: "edge", hole: i + 1, severity: "warning" });
  });
  return { values, issues };
}

/** Stores the picked holes in the profile. */
export function applyHoleTest(profile: FitProfile, kind: HoleKind, result: HoleTestResult, now = new Date()): FitProfile {
  if (result.values.length === 0) throw new Error("Hole test has no values");
  const holes = { ...profile.holes };
  for (const { row, to } of result.values) holes[row.type] = { ...holes[row.type], [row.size]: to };
  const next: FitProfile = { ...profile, holes, calibratedAt: { ...profile.calibratedAt, [kind]: now.toISOString() } };
  validateProfile(next);
  return withHistory(next, profile, "calibration", now);
}
