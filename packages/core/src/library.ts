/**
 * The part library, independent of where it is stored: types, input checks, the backup file format
 * and the `LibraryStore` interface. The server keeps the library in SQLite; a browser-only build can
 * keep it in IndexedDB. Both implement the same interface and pass the same contract tests
 * (`@partailor/core/library-contract`).
 */
import { MATES, type FeedbackRating, type Mate, type Severity } from "./feedback.js";
import { DEFAULT_NOZZLE, FITS, isNozzle, HOLE_TYPES, MATERIALS, MAX_HISTORY, MAX_PRINTER_NAME, SCREW_HOLES, validateProfile, type ProfileChange, type Fit, type FitProfile, type HoleType, type Material } from "./profile.js";
import { normalizePrinter, type CustomPrinter } from "./printers.js";
import { HELD, HELD_RATING, type Held } from "./hold.js";
import { FIT_SIZES, type FitUse } from "./probe.js";
import { randomId } from "./random.js";
import { checkMaterialName, normalizeOwnMaterial, type OwnMaterial } from "./materials.js";
import { normalizeScadLib, type ScadLib, type ScadLibSummary } from "./scadlibs.js";
import { normalizeCosts, type CostSettings } from "./costs.js";

/** How a printed part fitted (not to be confused with the calibration plate's `RATINGS`). */
export const PRINT_RATINGS = ["fits", "tight", "loose"] as const satisfies readonly FeedbackRating[];
type Rating = FeedbackRating;

export interface VersionInput {
  code: string;
  values: Record<string, unknown>;
  profile: FitProfile;
  /** Design conversation (opaque to the store), so the chat can continue later. */
  chat?: unknown;
  /** PNG data URL of the preview. */
  thumbnail?: string;
  note?: string;
}

export interface VersionSummary {
  n: number;
  material: Material;
  /** Missing for a built-in material. */
  ownMaterial?: string;
  profileName: string;
  calibrated: Calibrated;
  note: string | null;
  createdAt: string;
  hasThumbnail: boolean;
  feedback: Feedback[];
}

export type Calibrated = "none" | "partial" | "full";

export interface Version extends VersionSummary {
  code: string;
  values: Record<string, unknown>;
  profile: FitProfile;
  chat: unknown;
}

export interface Feedback {
  id: number;
  version: number;
  rating: Rating;
  /** Which connection the rating is about (absent for overall feedback). */
  mate: Mate | null;
  fit: Fit | null;
  severity: Severity;
  note: string | null;
  createdAt: string;
}

export interface FeedbackInput {
  rating: string;
  mate?: string;
  fit?: string;
  severity?: number;
  note?: string;
}

/** Feedback about one fit, with the clearance the part was printed with. */
export interface ProfileFeedback {
  partId: string;
  partName: string;
  version: number;
  rating: Rating;
  mate: Mate;
  fit: Fit;
  severity: Severity;
  clearance: number;
  note: string | null;
  createdAt: string;
}

/** What is rated about a printed test piece: the fit it has and the clearance it was printed with. */
export interface ProbeRatingInput {
  kind: string;
  size: readonly number[];
  fit?: string;
  mate?: string;
  /** Clearance (diameter, mm) of the fit when the piece was made. */
  clearance: number;
  /** Follows from `held` when that is set. */
  rating?: string;
  severity?: number;
  /** Set (maybe empty) for a part designed in another program, and with `held`: what it was. */
  part?: string;
  /** Set for an answer to "does it still hold?" (hold.ts), with what it is about. */
  held?: string;
  of?: string;
}

/** The rating of a test piece, or of a part from another program. It belongs to a profile (by id), not to a part. */
export interface ProbeRating extends FitUse {
  id: string;
  profileId: string;
  clearance: number;
  rating: Rating;
  severity: Severity;
  /** Set (maybe empty) for a part designed in another program, and with `held`: what it was. */
  part?: string;
  /** Set for an answer to "does it still hold?": no rating of a print. `of` tells which part (hold.ts). */
  held?: Held;
  of?: string;
  createdAt: string;
}

export interface PartSummary {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  versions: number;
  /** `ownMaterial` is missing for a built-in material. */
  latest: { n: number; material: Material; ownMaterial?: string; hasThumbnail: boolean };
  lastRating: Rating | null;
  /** Labels for sorting the library, e.g. "Kitchen", "Garden"; see `checkTags`. */
  tags: string[];
}

export interface Part extends Omit<PartSummary, "latest"> {
  history: VersionSummary[];
}

// --- Backup file ------------------------------------------------------------

export const BACKUP_FORMAT = "partailor-backup";
/** Written before the app was renamed. */
export const LEGACY_BACKUP_FORMAT = "print2fit-backup";
export const BACKUP_VERSION = 1;

export interface BackupFeedback {
  rating: Rating;
  mate: Mate | null;
  fit: Fit | null;
  severity: Severity;
  note: string | null;
  createdAt: string;
}

export interface BackupVersion {
  n: number;
  code: string;
  values: Record<string, unknown>;
  profile: FitProfile;
  chat: unknown;
  /** PNG data URL, or null. */
  thumbnail: string | null;
  note: string | null;
  createdAt: string;
  feedback: BackupFeedback[];
}

export interface BackupPart {
  id: string;
  name: string;
  /** Added after format version 1 was released; older files have none. */
  tags?: string[];
  createdAt: string;
  updatedAt: string;
  versions: BackupVersion[];
}

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  profiles: FitProfile[];
  parts: BackupPart[];
  /** The user's own printers; added after format version 1 was released, older files have none. */
  printers?: CustomPrinter[];
  /** The user's own materials; added after format version 1 was released, older files have none. */
  materials?: OwnMaterial[];
  /** The user's own OpenSCAD libraries; older files have none. */
  scadLibs?: ScadLib[];
  /** Ratings of test pieces; older files have none. */
  probeRatings?: ProbeRating[];
  /** Print cost settings; added after format version 1 was released, older files have none. */
  costs?: CostSettings;
}

export interface RestoreResult {
  profilesAdded: number;
  profilesKept: number;
  partsAdded: number;
  partsKept: number;
  printersAdded: number;
  printersKept: number;
  materialsAdded: number;
  materialsKept: number;
  scadLibsAdded: number;
  scadLibsKept: number;
  probeRatingsAdded: number;
  probeRatingsKept: number;
  /** The backup's cost settings were taken because none had been saved here. */
  costsAdded: boolean;
}

// --- The interface ------------------------------------------------------------

/**
 * Everything the app does with its library. Methods that address a missing part or version
 * resolve to `undefined` / `false`; invalid input rejects with an `InputError`.
 */
export interface LibraryStore {
  listProfiles(): Promise<FitProfile[]>;
  /**
   * Saves a profile. `seen` is the stored one the change was made to (null: there was none); a ConflictError tells that
   * it is another one by now, and nothing is saved. Without `seen` it is saved in any case.
   */
  putProfile(profile: unknown, seen?: FitProfile | null): Promise<FitProfile>;
  deleteProfile(id: string): Promise<boolean>;
  /** Ids of the profiles with ratings they learn from (of parts or test pieces), sorted; they need not be saved. */
  ratedProfiles(): Promise<string[]>;

  /** The user's own printers (with sizes), by name. */
  listPrinters(): Promise<CustomPrinter[]>;
  /** Adds or replaces a printer by name (cleaned with `normalizePrinter`). */
  putPrinter(printer: unknown): Promise<CustomPrinter>;
  deletePrinter(name: string): Promise<boolean>;

  /** The user's own materials, by name. */
  listMaterials(): Promise<OwnMaterial[]>;
  /** Adds or replaces a material by name (cleaned with `normalizeOwnMaterial`); capitals do not count. */
  putMaterial(material: unknown): Promise<OwnMaterial>;
  deleteMaterial(name: string): Promise<boolean>;

  /** The user's own OpenSCAD libraries, by name, without their files. */
  listScadLibs(): Promise<ScadLibSummary[]>;
  getScadLib(name: string): Promise<ScadLib | undefined>;
  /** Adds a library or replaces the one of that name. */
  putScadLib(lib: unknown): Promise<ScadLibSummary>;
  /** Whether the AI may know and use it. */
  setScadLibAi(name: string, ai: boolean): Promise<boolean>;
  deleteScadLib(name: string): Promise<boolean>;
  /** Saved parts with a version that uses the library, directly or through another one; by name. */
  partsUsingScadLib(name: string): Promise<{ id: string; name: string }[]>;

  /** Print cost settings; empty ones (without `updatedAt`) until the user saves any. */
  getCosts(): Promise<CostSettings>;
  /** Replaces the cost settings (cleaned with `normalizeCosts`) and stamps `updatedAt`. */
  putCosts(costs: unknown): Promise<CostSettings>;

  /** Newest change first; `query` matches part names and tags (case-insensitive substring). */
  listParts(query?: string): Promise<PartSummary[]>;
  createPart(name: string, version: VersionInput): Promise<{ id: string; n: number }>;
  addVersion(partId: string, version: VersionInput): Promise<number | undefined>;
  getPart(id: string): Promise<Part | undefined>;
  getVersion(id: string, n: number): Promise<Version | undefined>;
  /** PNG data URL of a version's preview. */
  thumbnail(id: string, n: number): Promise<string | undefined>;
  renamePart(id: string, name: string): Promise<boolean>;
  /** Replaces a part's tags (cleaned with `checkTags`); does not count as a change to the part. */
  setTags(id: string, tags: unknown): Promise<boolean>;
  deletePart(id: string): Promise<boolean>;

  addFeedback(partId: string, version: number, input: FeedbackInput): Promise<Feedback | undefined>;
  deleteFeedback(partId: string, id: number): Promise<boolean>;
  /** Fit feedback on parts printed with a profile (by id), oldest first. */
  profileFeedback(profileId: string): Promise<ProfileFeedback[]>;

  /** Rates a test piece made with a profile (by id; it need not be saved yet). */
  addProbeRating(profileId: string, input: ProbeRatingInput): Promise<ProbeRating>;
  deleteProbeRating(id: string): Promise<boolean>;
  /** Ratings of test pieces made with a profile, oldest first. */
  probeRatings(profileId: string): Promise<ProbeRating[]>;

  exportBackup(): Promise<Backup>;
  /**
   * Adds what is missing; a part or profile whose id, or a printer or material whose name, exists stays as it is. Cost settings
   * are taken only while none were saved.
   */
  restoreBackup(backup: unknown): Promise<RestoreResult>;
}

// --- Checks shared by every store ---------------------------------------------

export class InputError extends Error {}

/** Something was changed elsewhere since it was read. */
export class ConflictError extends Error {}

/** Throws a ConflictError unless the stored profile is the one the change was made to; see LibraryStore.putProfile. */
export function checkUnchanged(stored: FitProfile | undefined, seen: FitProfile | null | undefined): void {
  if (seen !== undefined && JSON.stringify(stored ?? null) !== JSON.stringify(seen)) throw new ConflictError("the profile was changed elsewhere");
}

export const MAX_THUMBNAIL = 512 * 1024;
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

const CHANGE_KEYS = new Set<string>([...FITS.flatMap((f) => [`printed.${f}`, `external.${f}`, `thread.${f}`]), "holeComp"]);

const isChangeKey = (what: unknown): boolean => {
  if (typeof what !== "string") return false;
  if (CHANGE_KEYS.has(what)) return true;
  const [h, type, ...rest] = what.split(".");
  const size = rest.join(".");
  return h === "hole" && SCREW_HOLES[size]?.[type as HoleType] !== undefined;
};

/** Calibrated screw holes of an untrusted profile: known types and sizes with a number. */
function normalizeHoles(input: unknown): FitProfile["holes"] {
  if (!input || typeof input !== "object") return undefined;
  const out: NonNullable<FitProfile["holes"]> = {};
  for (const type of HOLE_TYPES) {
    const sizes = (input as Record<string, unknown>)[type];
    if (!sizes || typeof sizes !== "object") continue;
    const clean: Record<string, number> = {};
    for (const [size, v] of Object.entries(sizes as Record<string, unknown>)) {
      if (SCREW_HOLES[size]?.[type] !== undefined) clean[size] = Number(v);
    }
    if (Object.keys(clean).length) out[type] = clean;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Keeps the well-formed entries of a profile's history (it is informational, so bad entries are dropped, not refused). */
function normalizeHistory(input: unknown): ProfileChange[] {
  if (!Array.isArray(input)) return [];
  const out: ProfileChange[] = [];
  for (const e of input.slice(-MAX_HISTORY)) {
    if (!e || typeof e !== "object") continue;
    const { at, source, changes } = e as Partial<ProfileChange>;
    if (typeof at !== "string" || Number.isNaN(Date.parse(at)) || (source !== "calibration" && source !== "feedback") || !Array.isArray(changes)) continue;
    const clean = changes
      .filter((c) => c && isChangeKey(c.what) && Number.isFinite(c.from) && Number.isFinite(c.to))
      .slice(0, 20)
      .map((c) => ({ what: c.what, from: Number(c.from), to: Number(c.to) }));
    out.push({ at, source, changes: clean });
  }
  return out;
}

export function normalizeProfile(input: unknown): FitProfile {
  const p = input as FitProfile;
  if (!p || typeof p !== "object" || typeof p.id !== "string" || typeof p.printer !== "string") {
    throw new InputError("profile: id and printer required");
  }
  if (!p.printer.trim() || p.printer.length > MAX_PRINTER_NAME) throw new InputError("profile: printer name empty or too long");
  if (!(MATERIALS as readonly string[]).includes(p.material)) throw new InputError(`profile: unknown material ${p.material}`);
  const ownMaterial = p.ownMaterial === undefined || p.ownMaterial === null ? undefined : checkMaterialName(p.ownMaterial);
  const nozzle: unknown = p.nozzle ?? DEFAULT_NOZZLE;
  if (!isNozzle(nozzle)) throw new InputError(`profile: unknown nozzle ${String(nozzle)}`);
  const profile: FitProfile = {
    id: p.id,
    printer: p.printer,
    material: p.material,
    ...(ownMaterial === undefined ? {} : { ownMaterial }),
    ...(nozzle === DEFAULT_NOZZLE ? {} : { nozzle }),
    printed: { loose: strict(p.printed?.loose), slide: strict(p.printed?.slide), press: strict(p.printed?.press) },
    external: { loose: strict(p.external?.loose), slide: strict(p.external?.slide), press: strict(p.external?.press) },
    ...(p.thread && typeof p.thread === "object"
      ? { thread: { loose: strict(p.thread.loose), slide: strict(p.thread.slide), press: strict(p.thread.press) } }
      : {}),
    holeComp: strict(p.holeComp),
    calibratedAt: {},
  };
  const holes = normalizeHoles(p.holes);
  if (holes) profile.holes = holes;
  for (const k of ["printed", "external", "thread", "insert", "screw"] as const) {
    const at = p.calibratedAt?.[k];
    if (typeof at === "string") profile.calibratedAt[k] = at;
  }
  const history = normalizeHistory(p.history);
  if (history.length) profile.history = history;
  // Only there to undo the last change, so a broken one is dropped, not refused.
  if (p.before && typeof p.before === "object") {
    try {
      const { printed, external, thread, holeComp, holes: heldHoles, calibratedAt } = normalizeProfile({ ...p.before, id: p.id, printer: p.printer, material: p.material, before: undefined });
      profile.before = { printed, external, ...(thread ? { thread } : {}), holeComp, ...(heldHoles ? { holes: heldHoles } : {}), calibratedAt };
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
    }
  }
  try {
    validateProfile(profile);
  } catch (e) {
    throw new InputError((e as Error).message);
  }
  return profile;
}

export function calibrationLabel(p: FitProfile): Calibrated {
  // The thread test is extra; "full" means holes for printed and for real parts.
  const n = [p.calibratedAt.printed, p.calibratedAt.external].filter(Boolean).length;
  return n === 2 ? "full" : n === 1 ? "partial" : "none";
}

export function checkName(name: unknown): string {
  const clean = typeof name === "string" ? name.trim() : "";
  if (!clean || clean.length > 120) throw new InputError("name must be 1–120 characters");
  return clean;
}

export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 30;

/**
 * Cleans a list of tags: trims and collapses spaces, drops empty ones and duplicates (ignoring case;
 * the first spelling stays), keeps the order. Too many or too long tags are an InputError.
 */
export function checkTags(input: unknown): string[] {
  if (!Array.isArray(input)) throw new InputError("tags must be a list");
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of input) {
    if (typeof t !== "string") throw new InputError("tags must be text");
    const clean = t.replace(/\s+/g, " ").trim();
    if (!clean) continue;
    if (clean.length > MAX_TAG_LENGTH) throw new InputError(`tags can be at most ${MAX_TAG_LENGTH} characters`);
    const key = clean.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  if (out.length > MAX_TAGS) throw new InputError(`at most ${MAX_TAGS} tags per part`);
  return out;
}

/** Bytes a base64 string decodes to. */
const optionalText = (v: unknown, what: string): string | null => {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new InputError(`${what} must be text`);
  return v.trim() || null;
};
/** A number, never one made up from null, true or an empty text. */
const strict = (v: unknown): number => (typeof v === "number" || (typeof v === "string" && v.trim() !== "") ? Number(v) : NaN);
const base64Bytes = (b64: string) => Math.floor((b64.length * 3) / 4) - (b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0);

export function checkThumbnail(dataUrl: unknown): string | null {
  if (dataUrl === undefined || dataUrl === null || dataUrl === "") return null;
  if (typeof dataUrl !== "string" || !PNG_DATA_URL.test(dataUrl)) throw new InputError("thumbnail must be a PNG data URL");
  if (base64Bytes(dataUrl.slice(dataUrl.indexOf(",") + 1)) > MAX_THUMBNAIL) throw new InputError("thumbnail too large");
  return dataUrl;
}

export interface CleanVersion {
  code: string;
  values: Record<string, unknown>;
  profile: FitProfile;
  chat: unknown;
  thumbnail: string | null;
  note: string | null;
}

export function checkVersion(v: VersionInput): CleanVersion {
  if (!v || typeof v.code !== "string" || !v.code.trim()) throw new InputError("code required");
  if (!v.values || typeof v.values !== "object" || Array.isArray(v.values)) throw new InputError("values must be an object");
  return {
    code: v.code,
    values: v.values,
    profile: normalizeProfile(v.profile),
    chat: v.chat === undefined ? null : v.chat,
    thumbnail: checkThumbnail(v.thumbnail),
    note: optionalText(v.note, "note"),
  };
}

export function checkFeedback(input: FeedbackInput): Omit<BackupFeedback, "createdAt"> {
  const { rating } = input ?? ({} as FeedbackInput);
  if (!(PRINT_RATINGS as readonly string[]).includes(rating)) throw new InputError(`rating must be one of ${PRINT_RATINGS.join(", ")}`);
  const mate = input.mate ?? null;
  const fit = input.fit ?? null;
  if ((mate === null) !== (fit === null)) throw new InputError("mate and fit go together");
  if (mate !== null && !(MATES as readonly string[]).includes(mate)) throw new InputError(`mate must be one of ${MATES.join(", ")}`);
  if (fit !== null && !(FITS as readonly string[]).includes(fit)) throw new InputError(`fit must be one of ${FITS.join(", ")}`);
  const severity = input.severity ?? 1;
  if (severity !== 1 && severity !== 2) throw new InputError("severity must be 1 or 2");
  return { rating: rating as Rating, mate: mate as Mate | null, fit: fit as Fit | null, severity, note: optionalText(input.note, "note")?.slice(0, 1000) ?? null };
}

/** Longest name of a part from another program. */
export const MAX_OTHER_PART = 80;

/** A new rating of a test piece, checked; with `id` and `createdAt` one from a backup. */
export function checkProbeRating(profileId: unknown, input: ProbeRatingInput & { id?: unknown; createdAt?: unknown }): ProbeRating {
  if (!isText(profileId, 300) || !profileId.trim()) throw new InputError("profile id missing");
  const { held, of } = input;
  if (held !== undefined && !(HELD as readonly string[]).includes(held)) throw new InputError(`held must be one of ${HELD.join(", ")}`);
  if (held !== undefined && (!isText(of, 300) || !of)) throw new InputError("held needs what it is about (of)");
  const { rating, mate, fit, severity } = checkFeedback({ ...input, rating: held === undefined ? (input.rating ?? "") : HELD_RATING[held as Held] });
  if (mate === null || fit === null) throw new InputError("mate and fit required");
  const { kind, size, clearance, id, createdAt } = input;
  const part = input.part === undefined ? undefined : (optionalText(input.part, "part")?.slice(0, MAX_OTHER_PART).trim() ?? "");
  if (typeof kind !== "string" || !Object.hasOwn(FIT_SIZES, kind)) throw new InputError(`kind must be one of ${Object.keys(FIT_SIZES).join(", ")}`);
  const sizes = FIT_SIZES[kind as FitUse["kind"]];
  if (!Array.isArray(size) || size.length !== sizes || !size.every((n) => Number.isFinite(n) && n > 0 && n <= 10_000)) throw new InputError(`size must be a list of ${sizes} positive numbers`);
  if (!Number.isFinite(clearance) || clearance < -1 || clearance > 2) throw new InputError("clearance must be between -1 and 2 mm");
  if (id !== undefined && (!isText(id, 100) || !id)) throw new InputError("id missing");
  return { id: (id as string | undefined) ?? randomId(), profileId, kind: kind as FitUse["kind"], size: [...size], fit, mate, clearance, rating, severity, ...(part === undefined ? {} : { part }), ...(held === undefined ? {} : { held: held as Held, of: of! }), createdAt: iso(createdAt) };
}

const isText = (v: unknown, max = 1000): v is string => typeof v === "string" && v.length <= max;
const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : new Date().toISOString());

/** Checks a whole backup file before anything is restored. */
export function parseBackup(input: unknown): { profiles: FitProfile[]; parts: BackupPart[]; printers: CustomPrinter[]; materials: OwnMaterial[]; scadLibs: ScadLib[]; probeRatings: ProbeRating[]; costs?: CostSettings } {
  const b = input as Partial<Backup> | null;
  if (!b || typeof b !== "object" || (b.format !== BACKUP_FORMAT && b.format !== LEGACY_BACKUP_FORMAT)) throw new InputError("not a Partailor backup file");
  if (typeof b.version !== "number" || b.version > BACKUP_VERSION) throw new InputError("backup is from a newer Partailor: update first");
  if (!Array.isArray(b.profiles) || !Array.isArray(b.parts)) throw new InputError("backup: profiles and parts missing");
  if (b.printers !== undefined && !Array.isArray(b.printers)) throw new InputError("backup: printers must be a list");
  const printers = (b.printers ?? []).map((p, i) => within(`backup printer ${i + 1}`, () => normalizePrinter(p)));
  if (b.materials !== undefined && !Array.isArray(b.materials)) throw new InputError("backup: materials must be a list");
  const materials = (b.materials ?? []).map((m, i) => within(`backup material ${i + 1}`, () => normalizeOwnMaterial(m)));
  if (b.scadLibs !== undefined && !Array.isArray(b.scadLibs)) throw new InputError("backup: scadLibs must be a list");
  const scadLibs = (b.scadLibs ?? []).map((l, i) => within(`backup library ${i + 1}`, () => normalizeScadLib(l)));
  if (b.probeRatings !== undefined && !Array.isArray(b.probeRatings)) throw new InputError("backup: probeRatings must be a list");
  const probeRatings = (b.probeRatings ?? []).map((r, i) => within(`backup test piece ${i + 1}`, () => checkProbeRating(r?.profileId, r)));
  const costs = b.costs === undefined || b.costs === null ? undefined : within("backup costs", () => normalizeCosts(b.costs));
  return { profiles: b.profiles.map((p) => normalizeProfile(p)), parts: b.parts.map((p, i) => checkBackupPart(p, i)), printers, materials, scadLibs, probeRatings, ...(costs && { costs }) };
}

/** Runs a check and names where in the backup it failed. */
function within<T>(where: string, check: () => T): T {
  try {
    return check();
  } catch (e) {
    throw new InputError(`${where}: ${(e as Error).message}`);
  }
}

function checkBackupPart(input: unknown, i: number): BackupPart {
  const p = input as Partial<BackupPart> | null;
  const where = `backup part ${i + 1}`;
  if (!p || typeof p !== "object" || !isText(p.id, 100) || !p.id) throw new InputError(`${where}: id missing`);
  const name = within(where, () => checkName(p.name));
  if (!Array.isArray(p.versions) || p.versions.length === 0) throw new InputError(`${where}: no versions`);
  const seen = new Set<number>();
  const versions = p.versions.map((v, j) =>
    within(`${where}, version ${j + 1}`, () => {
      if (!v || typeof v !== "object") throw new InputError("invalid");
      if (!Number.isInteger(v.n) || v.n < 1 || seen.has(v.n)) throw new InputError("bad number");
      seen.add(v.n);
      const feedback = (Array.isArray(v.feedback) ? v.feedback : []).map((f) => ({ ...checkFeedback(f as unknown as FeedbackInput), createdAt: iso(f?.createdAt) }));
      return { n: v.n, ...checkVersion(v as unknown as VersionInput), createdAt: iso(v.createdAt), feedback };
    }),
  );
  const tags = p.tags === undefined ? [] : within(where, () => checkTags(p.tags));
  return { id: p.id, name, tags, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt), versions };
}
