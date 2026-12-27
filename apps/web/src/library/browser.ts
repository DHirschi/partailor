/**
 * The part library in the browser's IndexedDB, for running Partailor without a server. Same
 * behaviour as the server's SQLite store: both pass the contract in `@partailor/core/library-contract`.
 *
 * Object stores: `profiles` (by id), `printers` (the user's own, by name), `materials` (own ones, by `materialKey`), `scadLibs` (OpenSCAD libraries, by `scadLibKey`), `parts` (by id; `seq` orders parts changed in the same
 * millisecond), `versions` (by [partId, n]; the preview is kept as a PNG data URL) and `feedback`
 * (auto-increment id, indexed by part), `probeRatings` (of test pieces, by id, indexed by profile), `settings` (app-wide settings by key, e.g. "costs").
 */
import {
  BACKUP_FORMAT,
  BACKUP_VERSION,
  calibrationLabel,
  emptyCosts,
  mateFits,
  normalizeCosts,
  type CostSettings,
  checkFeedback,
  byTime,
  checkName,
  checkProbeRating,
  checkTags,
  checkVersion,
  materialKey,
  namedLibs,
  normalizeScadLib,
  partsByName,
  reachesLib,
  scadLibKey,
  scadLibSummary,
  type ScadLib,
  type ScadLibSummary,
  normalizeOwnMaterial,
  normalizePrinter,
  checkUnchanged,
  normalizeProfile,
  parseBackup,
  profileName,
  randomId,
  type Backup,
  type BackupFeedback,
  type CustomPrinter,
  type OwnMaterial,
  type Feedback,
  type FitProfile,
  type LibraryStore,
  type Material,
  type Part,
  type PartSummary,
  type ProbeRating,
  type ProbeRatingInput,
  type ProfileFeedback,
  type RestoreResult,
  type Version,
  type VersionSummary,
} from "@partailor/core";

export const DB_NAME = "partailor-library";
const DB_VERSION = 6;
const ALL = ["profiles", "parts", "versions", "feedback", "printers", "materials", "scadLibs", "probeRatings", "settings"] as const;
type StoreName = (typeof ALL)[number];

interface PartRow {
  id: string;
  name: string;
  /** Missing in parts saved before tags existed. */
  tags?: string[];
  createdAt: string;
  updatedAt: string;
  seq: number;
}

interface VersionRow {
  partId: string;
  n: number;
  code: string;
  values: Record<string, unknown>;
  profile: FitProfile;
  material: Material;
  chat: unknown;
  thumbnail: string | null;
  note: string | null;
  createdAt: string;
}

interface FeedbackRow extends BackupFeedback {
  id?: number;
  partId: string;
  version: number;
}

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function openLibraryDb(name = DB_NAME, factory: IDBFactory = indexedDB): Promise<IDBDatabase> {
  const open = factory.open(name, DB_VERSION);
  open.onupgradeneeded = (event) => {
    const db = open.result;
    if (event.oldVersion < 1) {
      db.createObjectStore("profiles", { keyPath: "id" });
      db.createObjectStore("parts", { keyPath: "id" });
      db.createObjectStore("versions", { keyPath: ["partId", "n"] });
      db.createObjectStore("feedback", { keyPath: "id", autoIncrement: true }).createIndex("partId", "partId");
    }
    // Version 2: the user's own printers.
    if (event.oldVersion < 2) db.createObjectStore("printers", { keyPath: "name" });
    // Version 3: app-wide settings such as the print costs.
    if (event.oldVersion < 3) db.createObjectStore("settings", { keyPath: "key" });
    // Version 4: the user's own materials.
    if (event.oldVersion < 4) db.createObjectStore("materials");
    // Version 5: the user's own OpenSCAD libraries.
    if (event.oldVersion < 5) db.createObjectStore("scadLibs");
    // Version 6: ratings of test pieces.
    if (event.oldVersion < 6) db.createObjectStore("probeRatings", { keyPath: "id" }).createIndex("profileId", "profileId");
  };
  // Let a newer tab upgrade, or "delete all data" remove, the database instead of being blocked by this one.
  return req(open).then((db) => {
    db.onversionchange = () => db.close();
    return db;
  });
}

/** Deletes the whole library database of this browser. */
export function deleteLibraryDb(name = DB_NAME, factory: IDBFactory = indexedDB): Promise<void> {
  return new Promise((resolve, reject) => {
    const del = factory.deleteDatabase(name);
    del.onsuccess = () => resolve();
    del.onerror = () => reject(del.error ?? new Error("delete failed"));
  });
}

/** All versions of a part, oldest first. */
const versionRange = (partId: string) => IDBKeyRange.bound([partId, 0], [partId, Infinity]);
/** Structured clone keeps `undefined` and class instances; storing JSON keeps the server's semantics. */
const plain = <T>(v: T): T => (v === undefined || v === null ? v : (JSON.parse(JSON.stringify(v)) as T));

export class BrowserLibrary implements LibraryStore {
  constructor(private readonly db: IDBDatabase) {}

  static async open(name = DB_NAME, factory?: IDBFactory) {
    return new BrowserLibrary(await openLibraryDb(name, factory));
  }

  close() {
    this.db.close();
  }

  /**
   * Runs `fn` in one transaction and resolves with its result once the transaction has committed.
   * `fn` may only await IndexedDB requests of `tx`, or the transaction commits early.
   */
  private async run<T>(stores: readonly StoreName[], mode: IDBTransactionMode, fn: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    const tx = this.db.transaction(stores, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("transaction aborted"));
    });
    let result: T;
    try {
      result = await fn(tx);
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      done.catch(() => {});
      throw e;
    }
    await done;
    return result;
  }

  // --- Profiles -------------------------------------------------------------

  async listProfiles(): Promise<FitProfile[]> {
    // Keys come back sorted, like the server's ORDER BY id.
    return this.run(["profiles"], "readonly", (tx) => req(tx.objectStore("profiles").getAll() as IDBRequest<FitProfile[]>));
  }

  async putProfile(input: unknown, seen?: FitProfile | null): Promise<FitProfile> {
    const p = normalizeProfile(input);
    await this.run(["profiles"], "readwrite", async (tx) => {
      const s = tx.objectStore("profiles");
      checkUnchanged((await req(s.get(p.id))) as FitProfile | undefined, seen);
      await req(s.put(p));
    });
    return p;
  }

  async deleteProfile(id: string): Promise<boolean> {
    return this.run(["profiles"], "readwrite", async (tx) => {
      const s = tx.objectStore("profiles");
      if (!(await req(s.getKey(id)))) return false;
      await req(s.delete(id));
      return true;
    });
  }

  async ratedProfiles(): Promise<string[]> {
    return this.run(["versions", "feedback", "probeRatings"], "readonly", async (tx) => {
      const ids = new Set(((await req(tx.objectStore("probeRatings").getAll())) as ProbeRating[]).map((r) => r.profileId));
      for (const f of (await req(tx.objectStore("feedback").getAll())) as FeedbackRow[]) {
        if (f.mate === null) continue;
        const v = (await req(tx.objectStore("versions").get([f.partId, f.version]))) as VersionRow | undefined;
        if (v) ids.add(v.profile.id);
      }
      return [...ids].sort();
    });
  }

  // --- Printers -------------------------------------------------------------

  async listPrinters(): Promise<CustomPrinter[]> {
    return this.run(["printers"], "readonly", (tx) => req(tx.objectStore("printers").getAll() as IDBRequest<CustomPrinter[]>));
  }

  async putPrinter(input: unknown): Promise<CustomPrinter> {
    const p = normalizePrinter({ ...(input as object), updatedAt: undefined });
    await this.run(["printers"], "readwrite", (tx) => req(tx.objectStore("printers").put(p)));
    return p;
  }

  async deletePrinter(name: string): Promise<boolean> {
    return this.run(["printers"], "readwrite", async (tx) => {
      const s = tx.objectStore("printers");
      if (!(await req(s.getKey(name)))) return false;
      await req(s.delete(name));
      return true;
    });
  }

  // --- Materials ------------------------------------------------------------

  async listMaterials(): Promise<OwnMaterial[]> {
    return this.run(["materials"], "readonly", (tx) => req(tx.objectStore("materials").getAll() as IDBRequest<OwnMaterial[]>));
  }

  async putMaterial(input: unknown): Promise<OwnMaterial> {
    const m = normalizeOwnMaterial({ ...(input as object), updatedAt: undefined });
    await this.run(["materials"], "readwrite", (tx) => req(tx.objectStore("materials").put(m, materialKey(m.name))));
    return m;
  }

  async deleteMaterial(name: string): Promise<boolean> {
    return this.run(["materials"], "readwrite", async (tx) => {
      const s = tx.objectStore("materials");
      if ((await req(s.getKey(materialKey(name)))) === undefined) return false;
      await req(s.delete(materialKey(name)));
      return true;
    });
  }

  // --- Parts ----------------------------------------------------------------

  async listParts(query = ""): Promise<PartSummary[]> {
    const q = query.toLowerCase();
    return this.run(["parts", "versions", "feedback"], "readonly", async (tx) => {
      const parts = ((await req(tx.objectStore("parts").getAll())) as PartRow[]).filter(
        (p) => p.name.toLowerCase().includes(q) || (p.tags ?? []).some((t) => t.toLowerCase().includes(q)),
      );
      const out: PartSummary[] = [];
      for (const p of parts) {
        const latest = await this.latestVersion(tx, p.id);
        if (!latest) continue;
        out.push({
          id: p.id,
          name: p.name,
          tags: p.tags ?? [],
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          versions: latest.n,
          latest: { n: latest.n, material: latest.material, ...(latest.profile.ownMaterial === undefined ? {} : { ownMaterial: latest.profile.ownMaterial }), hasThumbnail: latest.thumbnail !== null },
          lastRating: (await this.lastFeedback(tx, p.id))?.rating ?? null,
        });
      }
      const seq = new Map(parts.map((p) => [p.id, p.seq]));
      return out.sort((a, b) => (a.updatedAt === b.updatedAt ? seq.get(b.id)! - seq.get(a.id)! : a.updatedAt < b.updatedAt ? 1 : -1));
    });
  }

  private async latestVersion(tx: IDBTransaction, partId: string): Promise<VersionRow | undefined> {
    const cursor = await req(tx.objectStore("versions").openCursor(versionRange(partId), "prev"));
    return (cursor?.value as VersionRow | undefined) ?? undefined;
  }

  private async lastFeedback(tx: IDBTransaction, partId: string): Promise<FeedbackRow | undefined> {
    const cursor = await req(tx.objectStore("feedback").index("partId").openCursor(IDBKeyRange.only(partId), "prev"));
    return (cursor?.value as FeedbackRow | undefined) ?? undefined;
  }

  private async nextSeq(tx: IDBTransaction): Promise<number> {
    const parts = (await req(tx.objectStore("parts").getAll())) as PartRow[];
    return parts.reduce((m, p) => Math.max(m, p.seq), 0) + 1;
  }

  async createPart(name: string, input: Parameters<LibraryStore["createPart"]>[1]): Promise<{ id: string; n: number }> {
    const clean = checkName(name);
    const v = checkVersion(input);
    const id = randomId();
    const now = new Date().toISOString();
    await this.run(["parts", "versions"], "readwrite", async (tx) => {
      const part: PartRow = { id, name: clean, tags: [], createdAt: now, updatedAt: now, seq: await this.nextSeq(tx) };
      await req(tx.objectStore("parts").add(part));
      await req(tx.objectStore("versions").add(versionRow(id, 1, v, now)));
    });
    return { id, n: 1 };
  }

  async addVersion(partId: string, input: Parameters<LibraryStore["addVersion"]>[1]): Promise<number | undefined> {
    const v = checkVersion(input);
    const now = new Date().toISOString();
    return this.run(["parts", "versions"], "readwrite", async (tx) => {
      const parts = tx.objectStore("parts");
      const part = (await req(parts.get(partId))) as PartRow | undefined;
      if (!part) return undefined;
      const n = ((await this.latestVersion(tx, partId))?.n ?? 0) + 1;
      await req(parts.put({ ...part, updatedAt: now }));
      await req(tx.objectStore("versions").add(versionRow(partId, n, v, now)));
      return n;
    });
  }

  async getPart(id: string): Promise<Part | undefined> {
    return this.run(["parts", "versions", "feedback"], "readonly", async (tx) => {
      const p = (await req(tx.objectStore("parts").get(id))) as PartRow | undefined;
      if (!p) return undefined;
      const rows = ((await req(tx.objectStore("versions").getAll(versionRange(id)))) as VersionRow[]).reverse();
      const feedback = await this.feedbackFor(tx, id);
      const history = rows.map((r) => summary(r, feedback));
      return {
        id: p.id,
        name: p.name,
        tags: p.tags ?? [],
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        versions: history.length,
        lastRating: feedback.at(-1)?.rating ?? null,
        history,
      };
    });
  }

  async getVersion(id: string, n: number): Promise<Version | undefined> {
    if (!Number.isInteger(n)) return undefined;
    return this.run(["versions", "feedback"], "readonly", async (tx) => {
      const r = (await req(tx.objectStore("versions").get([id, n]))) as VersionRow | undefined;
      if (!r) return undefined;
      return { ...summary(r, await this.feedbackFor(tx, id)), code: r.code, values: r.values, profile: r.profile, chat: r.chat };
    });
  }

  async thumbnail(id: string, n: number): Promise<string | undefined> {
    if (!Number.isInteger(n)) return undefined;
    const r = await this.run(["versions"], "readonly", (tx) => req(tx.objectStore("versions").get([id, n])) as Promise<VersionRow | undefined>);
    return r?.thumbnail ?? undefined;
  }

  async renamePart(id: string, name: string): Promise<boolean> {
    const clean = checkName(name);
    return this.run(["parts"], "readwrite", async (tx) => {
      const s = tx.objectStore("parts");
      const part = (await req(s.get(id))) as PartRow | undefined;
      if (!part) return false;
      await req(s.put({ ...part, name: clean, updatedAt: new Date().toISOString() }));
      return true;
    });
  }

  async setTags(id: string, tags: unknown): Promise<boolean> {
    const clean = checkTags(tags);
    return this.run(["parts"], "readwrite", async (tx) => {
      const s = tx.objectStore("parts");
      const part = (await req(s.get(id))) as PartRow | undefined;
      if (!part) return false;
      await req(s.put({ ...part, tags: clean }));
      return true;
    });
  }

  async deletePart(id: string): Promise<boolean> {
    return this.run(["parts", "versions", "feedback"], "readwrite", async (tx) => {
      if (!(await req(tx.objectStore("parts").getKey(id)))) return false;
      const fb = (await req(tx.objectStore("feedback").index("partId").getAllKeys(IDBKeyRange.only(id)))) as IDBValidKey[];
      for (const key of fb) await req(tx.objectStore("feedback").delete(key));
      await req(tx.objectStore("versions").delete(versionRange(id)));
      await req(tx.objectStore("parts").delete(id));
      return true;
    });
  }

  // --- Feedback -------------------------------------------------------------

  async addFeedback(partId: string, version: number, input: Parameters<LibraryStore["addFeedback"]>[2]): Promise<Feedback | undefined> {
    const f = checkFeedback(input);
    if (!Number.isInteger(version)) return undefined;
    const now = new Date().toISOString();
    return this.run(["versions", "feedback"], "readwrite", async (tx) => {
      if (!(await req(tx.objectStore("versions").getKey([partId, version])))) return undefined;
      const row: FeedbackRow = { partId, version, ...f, createdAt: now };
      const id = (await req(tx.objectStore("feedback").add(row))) as number;
      return { id, version, ...f, createdAt: now };
    });
  }

  async deleteFeedback(partId: string, id: number): Promise<boolean> {
    if (!Number.isInteger(id)) return false;
    return this.run(["feedback"], "readwrite", async (tx) => {
      const s = tx.objectStore("feedback");
      const row = (await req(s.get(id))) as FeedbackRow | undefined;
      if (row?.partId !== partId) return false;
      await req(s.delete(id));
      return true;
    });
  }

  async profileFeedback(profileId: string): Promise<ProfileFeedback[]> {
    return this.run(["parts", "versions", "feedback"], "readonly", async (tx) => {
      const rows = ((await req(tx.objectStore("feedback").getAll())) as FeedbackRow[]).filter((f) => f.mate !== null && f.fit !== null);
      const out: ProfileFeedback[] = [];
      for (const f of rows) {
        const v = (await req(tx.objectStore("versions").get([f.partId, f.version]))) as VersionRow | undefined;
        if (v?.profile.id !== profileId) continue;
        const part = (await req(tx.objectStore("parts").get(f.partId))) as PartRow;
        out.push({
          partId: f.partId,
          partName: part.name,
          version: f.version,
          rating: f.rating,
          mate: f.mate!,
          fit: f.fit!,
          severity: f.severity,
          clearance: mateFits(v.profile, f.mate!)[f.fit!],
          note: f.note,
          createdAt: f.createdAt,
        });
      }
      return out;
    });
  }

  async addProbeRating(profileId: string, input: ProbeRatingInput): Promise<ProbeRating> {
    const r = checkProbeRating(profileId, { ...input, id: undefined, createdAt: undefined });
    await this.run(["probeRatings"], "readwrite", (tx) => req(tx.objectStore("probeRatings").add(r)));
    return r;
  }

  async deleteProbeRating(id: string): Promise<boolean> {
    return this.run(["probeRatings"], "readwrite", async (tx) => {
      const s = tx.objectStore("probeRatings");
      if ((await req(s.getKey(id))) === undefined) return false;
      await req(s.delete(id));
      return true;
    });
  }

  async probeRatings(profileId: string): Promise<ProbeRating[]> {
    return byTime(await this.run(["probeRatings"], "readonly", (tx) => req(tx.objectStore("probeRatings").index("profileId").getAll(profileId) as IDBRequest<ProbeRating[]>)));
  }

  private async feedbackFor(tx: IDBTransaction, partId: string): Promise<Feedback[]> {
    const rows = (await req(tx.objectStore("feedback").index("partId").getAll(IDBKeyRange.only(partId)))) as FeedbackRow[];
    return rows.map(({ partId: _, ...f }) => f as Feedback);
  }

  // --- Print costs ----------------------------------------------------------

  async getCosts(): Promise<CostSettings> {
    const row = (await this.run(["settings"], "readonly", (tx) => req(tx.objectStore("settings").get("costs")))) as { data: CostSettings } | undefined;
    return row ? row.data : emptyCosts();
  }

  // --- OpenSCAD libraries ---------------------------------------------------

  private scadLibs(tx: IDBTransaction): Promise<ScadLib[]> {
    return req(tx.objectStore("scadLibs").getAll()) as Promise<ScadLib[]>;
  }

  async listScadLibs(): Promise<ScadLibSummary[]> {
    return (await this.run(["scadLibs"], "readonly", (tx) => this.scadLibs(tx))).map(scadLibSummary);
  }

  async getScadLib(name: string): Promise<ScadLib | undefined> {
    return this.run(["scadLibs"], "readonly", (tx) => req(tx.objectStore("scadLibs").get(scadLibKey(name))) as Promise<ScadLib | undefined>);
  }

  async putScadLib(input: unknown): Promise<ScadLibSummary> {
    const l = normalizeScadLib({ ...(input as object), updatedAt: undefined });
    await this.run(["scadLibs"], "readwrite", (tx) => req(tx.objectStore("scadLibs").put(l, scadLibKey(l.name))));
    return scadLibSummary(l);
  }

  async setScadLibAi(name: string, ai: boolean): Promise<boolean> {
    const l = await this.getScadLib(name);
    if (l) await this.putScadLib({ ...l, ai });
    return !!l;
  }

  async deleteScadLib(name: string): Promise<boolean> {
    return this.run(["scadLibs"], "readwrite", async (tx) => {
      const store = tx.objectStore("scadLibs");
      if ((await req(store.getKey(scadLibKey(name)))) === undefined) return false;
      await req(store.delete(scadLibKey(name)));
      return true;
    });
  }

  async partsUsingScadLib(name: string): Promise<{ id: string; name: string }[]> {
    return this.run(["scadLibs", "parts", "versions"], "readonly", async (tx) => {
      const libs = await this.scadLibs(tx);
      const names = reachesLib(libs, libs.find((l) => scadLibKey(l.name) === scadLibKey(name))?.name ?? name);
      const out = new Map<string, string>();
      for (const p of (await req(tx.objectStore("parts").getAll())) as PartRow[]) {
        const versions = (await req(tx.objectStore("versions").getAll(versionRange(p.id)))) as VersionRow[];
        if (versions.some((v) => namedLibs(v.code, names).length)) out.set(p.id, p.name);
      }
      return partsByName(out);
    });
  }

  async putCosts(input: unknown): Promise<CostSettings> {
    const data = { ...normalizeCosts(input), updatedAt: new Date().toISOString() };
    await this.run(["settings"], "readwrite", (tx) => req(tx.objectStore("settings").put({ key: "costs", data })));
    return data;
  }

  // --- Backup ---------------------------------------------------------------

  async exportBackup(): Promise<Backup> {
    return this.run(ALL, "readonly", async (tx) => {
      const profiles = (await req(tx.objectStore("profiles").getAll())) as FitProfile[];
      const printers = (await req(tx.objectStore("printers").getAll())) as CustomPrinter[];
      const materials = (await req(tx.objectStore("materials").getAll())) as OwnMaterial[];
      const scadLibs = await this.scadLibs(tx);
      const probeRatings = byTime((await req(tx.objectStore("probeRatings").getAll())) as ProbeRating[]);
      const parts = ((await req(tx.objectStore("parts").getAll())) as PartRow[]).sort((a, b) => (a.createdAt === b.createdAt ? a.seq - b.seq : a.createdAt < b.createdAt ? -1 : 1));
      const costs = ((await req(tx.objectStore("settings").get("costs"))) as { data: CostSettings } | undefined)?.data;
      const out: Backup = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), profiles, printers, materials, scadLibs, probeRatings, ...(costs && { costs }), parts: [] };
      for (const p of parts) {
        const versions = (await req(tx.objectStore("versions").getAll(versionRange(p.id)))) as VersionRow[];
        const feedback = await this.feedbackFor(tx, p.id);
        out.parts.push({
          id: p.id,
          name: p.name,
          tags: p.tags ?? [],
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
          versions: versions.map((v) => ({
            n: v.n,
            code: v.code,
            values: v.values,
            profile: v.profile,
            chat: v.chat,
            thumbnail: v.thumbnail,
            note: v.note,
            createdAt: v.createdAt,
            feedback: feedback
              .filter((f) => f.version === v.n)
              .map((f) => ({ rating: f.rating, mate: f.mate, fit: f.fit, severity: f.severity, note: f.note, createdAt: f.createdAt })),
          })),
        });
      }
      return out;
    });
  }

  async restoreBackup(input: unknown): Promise<RestoreResult> {
    const { profiles, parts, printers, materials, scadLibs, probeRatings, costs } = parseBackup(input);
    const result: RestoreResult = { profilesAdded: 0, profilesKept: 0, partsAdded: 0, partsKept: 0, printersAdded: 0, printersKept: 0, materialsAdded: 0, materialsKept: 0, scadLibsAdded: 0, scadLibsKept: 0, probeRatingsAdded: 0, probeRatingsKept: 0, costsAdded: false };
    const ratings: FeedbackRow[] = [];
    await this.run(ALL, "readwrite", async (tx) => {
      if (costs && !(await req(tx.objectStore("settings").getKey("costs")))) {
        await req(tx.objectStore("settings").add({ key: "costs", data: { ...costs, updatedAt: costs.updatedAt ?? new Date().toISOString() } }));
        result.costsAdded = true;
      }
      for (const p of printers) {
        if (await req(tx.objectStore("printers").getKey(p.name))) {
          result.printersKept++;
          continue;
        }
        await req(tx.objectStore("printers").add(p));
        result.printersAdded++;
      }
      for (const m of materials) {
        if ((await req(tx.objectStore("materials").getKey(materialKey(m.name)))) !== undefined) {
          result.materialsKept++;
          continue;
        }
        await req(tx.objectStore("materials").add(m, materialKey(m.name)));
        result.materialsAdded++;
      }
      for (const l of scadLibs) {
        if ((await req(tx.objectStore("scadLibs").getKey(scadLibKey(l.name)))) !== undefined) {
          result.scadLibsKept++;
          continue;
        }
        await req(tx.objectStore("scadLibs").add(l, scadLibKey(l.name)));
        result.scadLibsAdded++;
      }
      for (const r of probeRatings) {
        if ((await req(tx.objectStore("probeRatings").getKey(r.id))) !== undefined) {
          result.probeRatingsKept++;
          continue;
        }
        await req(tx.objectStore("probeRatings").add(r));
        result.probeRatingsAdded++;
      }
      for (const p of profiles) {
        if (await req(tx.objectStore("profiles").getKey(p.id))) {
          result.profilesKept++;
          continue;
        }
        await req(tx.objectStore("profiles").add(p));
        result.profilesAdded++;
      }
      let seq = await this.nextSeq(tx);
      for (const p of parts) {
        if (await req(tx.objectStore("parts").getKey(p.id))) {
          result.partsKept++;
          continue;
        }
        await req(tx.objectStore("parts").add({ id: p.id, name: p.name, tags: p.tags ?? [], createdAt: p.createdAt, updatedAt: p.updatedAt, seq: seq++ } satisfies PartRow));
        for (const v of [...p.versions].sort((a, b) => a.n - b.n)) {
          await req(tx.objectStore("versions").add(versionRow(p.id, v.n, { ...v, chat: v.chat ?? null }, v.createdAt)));
          for (const f of v.feedback) ratings.push({ partId: p.id, version: v.n, ...f });
        }
        result.partsAdded++;
      }
      // Ratings are read in the order they were stored, so all of them go in by time.
      ratings.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      for (const f of ratings) await req(tx.objectStore("feedback").add(f));
    });
    return result;
  }
}

function versionRow(partId: string, n: number, v: ReturnType<typeof checkVersion>, createdAt: string): VersionRow {
  return {
    partId,
    n,
    code: v.code,
    values: plain(v.values),
    profile: v.profile,
    material: v.profile.material,
    chat: plain(v.chat),
    thumbnail: v.thumbnail,
    note: v.note,
    createdAt,
  };
}

function summary(r: VersionRow, feedback: Feedback[]): VersionSummary {
  return {
    n: r.n,
    material: r.material,
    ...(r.profile.ownMaterial === undefined ? {} : { ownMaterial: r.profile.ownMaterial }),
    profileName: profileName(r.profile),
    calibrated: calibrationLabel(r.profile),
    note: r.note,
    createdAt: r.createdAt,
    hasThumbnail: r.thumbnail !== null,
    feedback: feedback.filter((f) => f.version === r.n),
  };
}
