/**
 * Local library in SQLite (node:sqlite, no native dependency): fit profiles,
 * parts with numbered versions, print feedback per version, and ratings of test pieces per profile.
 */
import {
  calibrationLabel,
  checkFeedback,
  checkName,
  checkProbeRating,
  checkTags,
  checkVersion,
  emptyCosts,
  mateFits,
  loadUsedLibs,
  materialKey,
  mountedFiles,
  namedLibs,
  normalizeScadLib,
  partsByName,
  reachesLib,
  scadLibKey,
  scadLibSummary,
  type ScadLib,
  type ScadLibSummary,
  normalizeCosts,
  normalizeOwnMaterial,
  normalizePrinter,
  checkUnchanged,
  normalizeProfile,
  type CostSettings,
  profileName,
  type CustomPrinter,
  type Feedback,
  type FeedbackInput,
  type FitProfile,
  type LibraryStore,
  type Material,
  type OwnMaterial,
  type Part,
  type PartSummary,
  type ProbeRating,
  type ProbeRatingInput,
  type ProfileFeedback,
  type FeedbackRating as Rating,
  type Fit,
  type Mate,
  type Severity,
  type Version,
  type VersionInput,
  type VersionSummary,
} from "@partailor/core";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { snapshotOf } from "../system/snapshots.js";
import { exportBackup, restoreBackup } from "./backup.js";

export { InputError, normalizeProfile, PRINT_RATINGS as RATINGS } from "@partailor/core";
export type { Feedback, FeedbackInput, FeedbackRating as Rating, Part, PartSummary, ProfileFeedback, Version, VersionInput, VersionSummary } from "@partailor/core";

const SCHEMA = [
  // v1
  `CREATE TABLE profiles (
     id TEXT PRIMARY KEY,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE parts (
     id TEXT PRIMARY KEY,
     name TEXT NOT NULL,
     created_at TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );
   CREATE TABLE versions (
     part_id TEXT NOT NULL REFERENCES parts(id) ON DELETE CASCADE,
     n INTEGER NOT NULL,
     code TEXT NOT NULL,
     params TEXT NOT NULL,
     profile TEXT NOT NULL,
     material TEXT NOT NULL,
     chat TEXT,
     thumbnail BLOB,
     note TEXT,
     created_at TEXT NOT NULL,
     PRIMARY KEY (part_id, n)
   );
   CREATE TABLE feedback (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     part_id TEXT NOT NULL,
     version INTEGER NOT NULL,
     rating TEXT NOT NULL CHECK (rating IN ('fits', 'tight', 'loose')),
     note TEXT,
     created_at TEXT NOT NULL,
     FOREIGN KEY (part_id, version) REFERENCES versions(part_id, n) ON DELETE CASCADE
   );`,
  // v2: feedback names the fit it is about, so it can refine the profile
  `ALTER TABLE feedback ADD COLUMN mate TEXT CHECK (mate IN ('external', 'printed'));
   ALTER TABLE feedback ADD COLUMN fit TEXT CHECK (fit IN ('loose', 'slide', 'press'));
   ALTER TABLE feedback ADD COLUMN severity INTEGER NOT NULL DEFAULT 1 CHECK (severity IN (1, 2));`,
  // v3: tags for sorting the library (JSON list of strings)
  `ALTER TABLE parts ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';`,
  // v4: the user's own printers with their build volume
  `CREATE TABLE printers (
     name TEXT PRIMARY KEY,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );`,
  // v5: app-wide settings kept with the library, such as the print costs (key "costs")
  `CREATE TABLE settings (
     key TEXT PRIMARY KEY,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );`,
  // v6: ratings of printed threads (SQLite cannot change a CHECK, so the table is made anew)
  `CREATE TABLE feedback_v6 (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     part_id TEXT NOT NULL,
     version INTEGER NOT NULL,
     rating TEXT NOT NULL CHECK (rating IN ('fits', 'tight', 'loose')),
     note TEXT,
     created_at TEXT NOT NULL,
     mate TEXT CHECK (mate IN ('external', 'printed', 'thread')),
     fit TEXT CHECK (fit IN ('loose', 'slide', 'press')),
     severity INTEGER NOT NULL DEFAULT 1 CHECK (severity IN (1, 2)),
     FOREIGN KEY (part_id, version) REFERENCES versions(part_id, n) ON DELETE CASCADE
   );
   INSERT INTO feedback_v6 (id, part_id, version, rating, note, created_at, mate, fit, severity)
     SELECT id, part_id, version, rating, note, created_at, mate, fit, severity FROM feedback;
   DROP TABLE feedback;
   ALTER TABLE feedback_v6 RENAME TO feedback;`,
  // v7: the user's own materials (key: the name in small letters)
  `CREATE TABLE materials (
     key TEXT PRIMARY KEY,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );`,
  // v8: the user's own OpenSCAD libraries (key: the name in small letters)
  `CREATE TABLE scad_libs (
     key TEXT PRIMARY KEY,
     data TEXT NOT NULL,
     updated_at TEXT NOT NULL
   );`,
  // v9: ratings of test pieces, which belong to a profile instead of a part
  `CREATE TABLE probe_ratings (
     id TEXT PRIMARY KEY,
     profile_id TEXT NOT NULL,
     data TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX probe_ratings_profile ON probe_ratings (profile_id);`,
];

const toPng = (dataUrl: string | null) => (dataUrl ? Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64") : null);

export class Store {
  readonly db: DatabaseSync;

  constructor(readonly file: string) {
    if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
    this.migrate();
  }

  /** PRAGMA user_version: how many schema steps the database has. */
  schemaVersion(): number {
    return (this.db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version;
  }

  private migrate() {
    const user_version = this.schemaVersion();
    // A database with data gets a copy before it changes, so an older version can still use the copy.
    if (user_version > 0 && user_version < SCHEMA.length) snapshotOf(this.db, this.file, "migration");
    for (let v = user_version; v < SCHEMA.length; v++) {
      this.tx(() => {
        this.db.exec(SCHEMA[v]!);
        this.db.exec(`PRAGMA user_version = ${v + 1}`);
      });
    }
  }

  private tx<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const r = fn();
      this.db.exec("COMMIT");
      return r;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  close() {
    this.db.close();
  }

  // --- Profiles -------------------------------------------------------------

  listProfiles(): FitProfile[] {
    const rows = this.db.prepare("SELECT data FROM profiles ORDER BY id").all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as FitProfile);
  }

  putProfile(input: unknown, seen?: FitProfile | null): FitProfile {
    const p = normalizeProfile(input);
    const row = this.db.prepare("SELECT data FROM profiles WHERE id = ?").get(p.id) as { data: string } | undefined;
    checkUnchanged(row && (JSON.parse(row.data) as FitProfile), seen);
    this.db
      .prepare("INSERT INTO profiles (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(p.id, JSON.stringify(p), new Date().toISOString());
    return p;
  }

  deleteProfile(id: string): boolean {
    return this.db.prepare("DELETE FROM profiles WHERE id = ?").run(id).changes > 0;
  }

  /** Ids of the profiles with ratings they learn from, sorted; they need not be saved. */
  ratedProfiles(): string[] {
    const rows = this.db
      .prepare(
        `SELECT json_extract(v.profile, '$.id') AS id FROM feedback f JOIN versions v ON v.part_id = f.part_id AND v.n = f.version WHERE f.mate IS NOT NULL
         UNION SELECT profile_id FROM probe_ratings ORDER BY 1`,
      )
      .all() as { id: string }[];
    return rows.map((r) => r.id);
  }

  // --- Printers -------------------------------------------------------------

  listPrinters(): CustomPrinter[] {
    const rows = this.db.prepare("SELECT data FROM printers ORDER BY name").all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as CustomPrinter);
  }

  putPrinter(input: unknown): CustomPrinter {
    const p = normalizePrinter({ ...(input as object), updatedAt: undefined });
    this.db
      .prepare("INSERT INTO printers (name, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(p.name, JSON.stringify(p), p.updatedAt!);
    return p;
  }

  deletePrinter(name: string): boolean {
    return this.db.prepare("DELETE FROM printers WHERE name = ?").run(name).changes > 0;
  }

  // --- Materials ------------------------------------------------------------

  listMaterials(): OwnMaterial[] {
    const rows = this.db.prepare("SELECT data FROM materials ORDER BY key").all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as OwnMaterial);
  }

  putMaterial(input: unknown): OwnMaterial {
    const m = normalizeOwnMaterial({ ...(input as object), updatedAt: undefined });
    this.db
      .prepare("INSERT INTO materials (key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(materialKey(m.name), JSON.stringify(m), m.updatedAt!);
    return m;
  }

  deleteMaterial(name: string): boolean {
    return this.db.prepare("DELETE FROM materials WHERE key = ?").run(materialKey(name)).changes > 0;
  }

  // --- OpenSCAD libraries ---------------------------------------------------

  /** With their files, by name. */
  scadLibs(): ScadLib[] {
    const rows = this.db.prepare("SELECT data FROM scad_libs ORDER BY key").all() as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as ScadLib);
  }

  listScadLibs(): ScadLibSummary[] {
    return this.scadLibs().map(scadLibSummary);
  }

  getScadLib(name: string): ScadLib | undefined {
    const row = this.db.prepare("SELECT data FROM scad_libs WHERE key = ?").get(scadLibKey(name)) as { data: string } | undefined;
    return row && (JSON.parse(row.data) as ScadLib);
  }

  putScadLib(input: unknown): ScadLibSummary {
    const l = normalizeScadLib({ ...(input as object), updatedAt: undefined });
    this.db
      .prepare("INSERT INTO scad_libs (key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(scadLibKey(l.name), JSON.stringify(l), l.updatedAt!);
    return scadLibSummary(l);
  }

  setScadLibAi(name: string, ai: boolean): boolean {
    const l = this.getScadLib(name);
    if (l) this.putScadLib({ ...l, ai });
    return !!l;
  }

  deleteScadLib(name: string): boolean {
    return this.db.prepare("DELETE FROM scad_libs WHERE key = ?").run(scadLibKey(name)).changes > 0;
  }

  partsUsingScadLib(name: string): { id: string; name: string }[] {
    const names = reachesLib(this.scadLibs(), this.getScadLib(name)?.name ?? name);
    const out = new Map<string, string>();
    for (const n of names) {
      const rows = this.db.prepare("SELECT p.id, p.name, v.code FROM parts p JOIN versions v ON v.part_id = p.id WHERE instr(v.code, ?) > 0").iterate(n) as Iterable<{ id: string; name: string; code: string }>;
      for (const r of rows) if (!out.has(r.id) && namedLibs(r.code, names).length) out.set(r.id, r.name);
    }
    return partsByName(out);
  }

  /** The files of the own libraries this code needs, as they lie next to partailor.scad. */
  async scadFilesFor(code: string): Promise<Record<string, string>> {
    const names = (this.db.prepare("SELECT json_extract(data, '$.name') AS name FROM scad_libs").all() as { name: string }[]).map((r) => r.name);
    return names.length ? mountedFiles(await loadUsedLibs(code, names, (n) => this.getScadLib(n))) : {};
  }

  // --- Print costs ----------------------------------------------------------

  getCosts(): CostSettings {
    const row = this.db.prepare("SELECT data FROM settings WHERE key = 'costs'").get() as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as CostSettings) : emptyCosts();
  }

  putCosts(input: unknown): CostSettings {
    const c = { ...normalizeCosts(input), updatedAt: new Date().toISOString() };
    this.db
      .prepare("INSERT INTO settings (key, data, updated_at) VALUES ('costs', ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at")
      .run(JSON.stringify(c), c.updatedAt);
    return c;
  }

  // --- Parts ----------------------------------------------------------------

  listParts(query = ""): PartSummary[] {
    const rows = this.db
      .prepare(
        `SELECT p.id, p.name, p.tags, p.created_at, p.updated_at,
                v.n, v.material, json_extract(v.profile, '$.ownMaterial') AS own_material, v.thumbnail IS NOT NULL AS has_thumb,
                (SELECT rating FROM feedback f WHERE f.part_id = p.id ORDER BY f.id DESC LIMIT 1) AS last_rating
         FROM parts p JOIN versions v ON v.part_id = p.id AND v.n = (SELECT MAX(n) FROM versions WHERE part_id = p.id)
         ORDER BY p.updated_at DESC, p.rowid DESC`,
      )
      .all() as Record<string, string | number | null>[];
    // SQLite's LIKE ignores case for ASCII letters only, so umlauts are compared here.
    const q = query.toLowerCase();
    const found = rows.map((r) => ({ r, tags: JSON.parse(r.tags as string) as string[] })).filter(({ r, tags }) => (r.name as string).toLowerCase().includes(q) || tags.some((t) => t.toLowerCase().includes(q)));
    return found.map(({ r, tags }) => ({
      id: r.id as string,
      name: r.name as string,
      createdAt: r.created_at as string,
      updatedAt: r.updated_at as string,
      versions: r.n as number,
      latest: { n: r.n as number, material: r.material as Material, ...(r.own_material === null ? {} : { ownMaterial: r.own_material as string }), hasThumbnail: r.has_thumb === 1 },
      lastRating: (r.last_rating as Rating | null) ?? null,
      tags,
    }));
  }

  createPart(name: string, version: VersionInput): { id: string; n: number } {
    const clean = checkName(name);
    const id = randomUUID();
    const now = new Date().toISOString();
    return this.tx(() => {
      this.db.prepare("INSERT INTO parts (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)").run(id, clean, now, now);
      return { id, n: this.insertVersion(id, version, now) };
    });
  }

  addVersion(partId: string, version: VersionInput): number | undefined {
    const now = new Date().toISOString();
    return this.tx(() => {
      const touched = this.db.prepare("UPDATE parts SET updated_at = ? WHERE id = ?").run(now, partId).changes;
      return touched ? this.insertVersion(partId, version, now) : undefined;
    });
  }

  private insertVersion(partId: string, input: VersionInput, now: string): number {
    const v = checkVersion(input);
    const { next } = this.db.prepare("SELECT COALESCE(MAX(n), 0) + 1 AS next FROM versions WHERE part_id = ?").get(partId) as { next: number };
    this.db
      .prepare(
        "INSERT INTO versions (part_id, n, code, params, profile, material, chat, thumbnail, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        partId,
        next,
        v.code,
        JSON.stringify(v.values),
        JSON.stringify(v.profile),
        v.profile.material,
        v.chat === null ? null : JSON.stringify(v.chat),
        toPng(v.thumbnail),
        v.note,
        now,
      );
    return next;
  }

  getPart(id: string): Part | undefined {
    const p = this.db.prepare("SELECT id, name, tags, created_at, updated_at FROM parts WHERE id = ?").get(id) as
      | Record<string, string>
      | undefined;
    if (!p) return undefined;
    const rows = this.db
      .prepare("SELECT n, profile, material, note, created_at, thumbnail IS NOT NULL AS has_thumb FROM versions WHERE part_id = ? ORDER BY n DESC")
      .all(id) as Record<string, string | number | null>[];
    const feedback = this.feedbackFor(id);
    const history = rows.map((r) => summary(r, feedback));
    return {
      id: p.id!,
      name: p.name!,
      tags: JSON.parse(p.tags!) as string[],
      createdAt: p.created_at!,
      updatedAt: p.updated_at!,
      versions: history.length,
      lastRating: feedback.at(-1)?.rating ?? null,
      history,
    };
  }

  getVersion(id: string, n: number): Version | undefined {
    const r = this.db
      .prepare("SELECT n, code, params, profile, material, chat, note, created_at, thumbnail IS NOT NULL AS has_thumb FROM versions WHERE part_id = ? AND n = ?")
      .get(id, n) as Record<string, string | number | null> | undefined;
    if (!r) return undefined;
    return {
      ...summary(r, this.feedbackFor(id)),
      code: r.code as string,
      values: JSON.parse(r.params as string) as Record<string, unknown>,
      profile: JSON.parse(r.profile as string) as FitProfile,
      chat: r.chat === null ? null : JSON.parse(r.chat as string),
    };
  }

  thumbnail(id: string, n: number): Uint8Array | undefined {
    const r = this.db.prepare("SELECT thumbnail FROM versions WHERE part_id = ? AND n = ?").get(id, n) as
      | { thumbnail: Uint8Array | null }
      | undefined;
    return r?.thumbnail ?? undefined;
  }

  setTags(id: string, tags: unknown): boolean {
    return this.db.prepare("UPDATE parts SET tags = ? WHERE id = ?").run(JSON.stringify(checkTags(tags)), id).changes > 0;
  }

  renamePart(id: string, name: string): boolean {
    return this.db.prepare("UPDATE parts SET name = ?, updated_at = ? WHERE id = ?").run(checkName(name), new Date().toISOString(), id).changes > 0;
  }

  deletePart(id: string): boolean {
    return this.tx(() => {
      this.db.prepare("DELETE FROM feedback WHERE part_id = ?").run(id);
      return this.db.prepare("DELETE FROM parts WHERE id = ?").run(id).changes > 0;
    });
  }

  addFeedback(partId: string, version: number, input: FeedbackInput): Feedback | undefined {
    const f = checkFeedback(input);
    if (!this.db.prepare("SELECT 1 FROM versions WHERE part_id = ? AND n = ?").get(partId, version)) return undefined;
    const now = new Date().toISOString();
    const { lastInsertRowid } = this.db
      .prepare("INSERT INTO feedback (part_id, version, rating, mate, fit, severity, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(partId, version, f.rating, f.mate, f.fit, f.severity, f.note, now);
    return { id: Number(lastInsertRowid), version, ...f, createdAt: now };
  }

  /** Fit feedback on parts printed with a profile (by id), oldest first. */
  profileFeedback(profileId: string): ProfileFeedback[] {
    const rows = this.db
      .prepare(
        `SELECT f.part_id, p.name, f.version, f.rating, f.mate, f.fit, f.severity, f.note, f.created_at, v.profile
         FROM feedback f JOIN versions v ON v.part_id = f.part_id AND v.n = f.version JOIN parts p ON p.id = f.part_id
         WHERE f.mate IS NOT NULL AND json_extract(v.profile, '$.id') = ?
         ORDER BY f.id`,
      )
      .all(profileId) as Record<string, string | number | null>[];
    return rows.map((r) => {
      const mate = r.mate as Mate;
      const fit = r.fit as Fit;
      const profile = JSON.parse(r.profile as string) as FitProfile;
      return {
        partId: r.part_id as string,
        partName: r.name as string,
        version: r.version as number,
        rating: r.rating as Rating,
        mate,
        fit,
        severity: r.severity as Severity,
        clearance: mateFits(profile, mate)[fit],
        note: r.note as string | null,
        createdAt: r.created_at as string,
      };
    });
  }

  deleteFeedback(partId: string, id: number): boolean {
    return this.db.prepare("DELETE FROM feedback WHERE part_id = ? AND id = ?").run(partId, id).changes > 0;
  }

  addProbeRating(profileId: string, input: ProbeRatingInput): ProbeRating {
    const r = checkProbeRating(profileId, { ...input, id: undefined, createdAt: undefined });
    this.insertProbeRating(r);
    return r;
  }

  /** False when a rating with this id exists; that one stays. */
  insertProbeRating(r: ProbeRating): boolean {
    return this.db.prepare("INSERT INTO probe_ratings (id, profile_id, data, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO NOTHING").run(r.id, r.profileId, JSON.stringify(r), r.createdAt).changes > 0;
  }

  deleteProbeRating(id: string): boolean {
    return this.db.prepare("DELETE FROM probe_ratings WHERE id = ?").run(id).changes > 0;
  }

  /** Ratings of test pieces, oldest first: those made with one profile (by id), or all. */
  probeRatings(profileId?: string): ProbeRating[] {
    const rows = this.db.prepare("SELECT data FROM probe_ratings WHERE ?1 IS NULL OR profile_id = ?1 ORDER BY created_at, rowid").all(profileId ?? null) as { data: string }[];
    return rows.map((r) => JSON.parse(r.data) as ProbeRating);
  }

  private feedbackFor(partId: string): Feedback[] {
    const rows = this.db
      .prepare("SELECT id, version, rating, mate, fit, severity, note, created_at FROM feedback WHERE part_id = ? ORDER BY id")
      .all(partId) as Record<string, string | number | null>[];
    return rows.map((r) => ({
      id: r.id as number,
      version: r.version as number,
      rating: r.rating as Rating,
      mate: r.mate as Mate | null,
      fit: r.fit as Fit | null,
      severity: r.severity as Severity,
      note: r.note as string | null,
      createdAt: r.created_at as string,
    }));
  }
}

function summary(r: Record<string, string | number | null>, feedback: Feedback[]): VersionSummary {
  const profile = JSON.parse(r.profile as string) as FitProfile;
  return {
    n: r.n as number,
    material: r.material as Material,
    ...(profile.ownMaterial === undefined ? {} : { ownMaterial: profile.ownMaterial }),
    profileName: profileName(profile),
    calibrated: calibrationLabel(profile),
    note: (r.note as string | null) ?? null,
    createdAt: r.created_at as string,
    hasThumbnail: r.has_thumb === 1,
    feedback: feedback.filter((f) => f.version === r.n),
  };
}

/** The SQLite store behind the async interface every library store shares. */
export function asLibraryStore(store: Store): LibraryStore {
  const later =
    <A extends unknown[], R>(fn: (...args: A) => R) =>
    async (...args: A) =>
      fn(...args);
  return {
    listProfiles: later(() => store.listProfiles()),
    putProfile: later((p: unknown, seen?: FitProfile | null) => store.putProfile(p, seen)),
    deleteProfile: later((id: string) => store.deleteProfile(id)),
    ratedProfiles: later(() => store.ratedProfiles()),
    listPrinters: later(() => store.listPrinters()),
    putPrinter: later((p: unknown) => store.putPrinter(p)),
    deletePrinter: later((name: string) => store.deletePrinter(name)),
    listMaterials: later(() => store.listMaterials()),
    putMaterial: later((m: unknown) => store.putMaterial(m)),
    deleteMaterial: later((name: string) => store.deleteMaterial(name)),
    listScadLibs: later(() => store.listScadLibs()),
    getScadLib: later((name: string) => store.getScadLib(name)),
    putScadLib: later((l: unknown) => store.putScadLib(l)),
    setScadLibAi: later((name: string, ai: boolean) => store.setScadLibAi(name, ai)),
    deleteScadLib: later((name: string) => store.deleteScadLib(name)),
    partsUsingScadLib: later((name: string) => store.partsUsingScadLib(name)),
    getCosts: later(() => store.getCosts()),
    putCosts: later((c: unknown) => store.putCosts(c)),
    listParts: later((q?: string) => store.listParts(q)),
    createPart: later((name: string, v: VersionInput) => store.createPart(name, v)),
    addVersion: later((id: string, v: VersionInput) => store.addVersion(id, v)),
    getPart: later((id: string) => store.getPart(id)),
    getVersion: later((id: string, n: number) => store.getVersion(id, n)),
    thumbnail: later((id: string, n: number) => {
      const png = store.thumbnail(id, n);
      return png ? `data:image/png;base64,${Buffer.from(png).toString("base64")}` : undefined;
    }),
    renamePart: later((id: string, name: string) => store.renamePart(id, name)),
    setTags: later((id: string, tags: unknown) => store.setTags(id, tags)),
    deletePart: later((id: string) => store.deletePart(id)),
    addFeedback: later((id: string, n: number, input: FeedbackInput) => store.addFeedback(id, n, input)),
    deleteFeedback: later((id: string, fid: number) => store.deleteFeedback(id, fid)),
    profileFeedback: later((profileId: string) => store.profileFeedback(profileId)),
    addProbeRating: later((profileId: string, input: ProbeRatingInput) => store.addProbeRating(profileId, input)),
    deleteProbeRating: later((id: string) => store.deleteProbeRating(id)),
    probeRatings: later((profileId: string) => store.probeRatings(profileId)),
    exportBackup: later(() => exportBackup(store)),
    restoreBackup: later((b: unknown) => restoreBackup(store, b)),
  };
}
