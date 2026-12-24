/**
 * Copies of the library database taken before an update, a rollback and every database migration, kept in
 * <data>/snapshots/ (the newest KEEP of them). A copy is a whole SQLite file made with VACUUM INTO, plus a small
 * JSON file that says when and why it was taken, the schema version and, for updates, the image it belongs to.
 * "Back to the previous version" puts the copy taken before the last update back in place.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export const KEEP_SNAPSHOTS = 3;

export type SnapshotReason = "update" | "migration" | "rollback";

export interface SnapshotMeta {
  name: string;
  at: string;
  reason: SnapshotReason;
  /** PRAGMA user_version of the copy. */
  schema: number;
  /** Image id of the version that wrote this database (updates and rollbacks). */
  image?: string;
}

const NAME = /^partailor-[0-9TZ-]+-(update|migration|rollback)(-\d+)?\.db$/;

export const snapshotDir = (dbFile: string) => path.join(path.dirname(dbFile), "snapshots");

/** Copies an open database. Returns undefined for an in-memory one. */
export function snapshotOf(db: DatabaseSync, dbFile: string, reason: SnapshotReason, extra: { image?: string } = {}, keep = KEEP_SNAPSHOTS): SnapshotMeta | undefined {
  if (dbFile === ":memory:") return undefined;
  const dir = snapshotDir(dbFile);
  fs.mkdirSync(dir, { recursive: true });
  const at = new Date().toISOString();
  const stamp = at.replace(/[:.]/g, "-");
  let name = `partailor-${stamp}-${reason}.db`;
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `partailor-${stamp}-${reason}-${i}.db`;
  const { user_version } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  const target = path.join(dir, name);
  try {
    db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  } catch (e) {
    fs.rmSync(target, { force: true }); // e.g. disk full: no half copy stays behind
    throw e;
  }
  const meta: SnapshotMeta = { name, at, reason, schema: user_version, ...(extra.image ? { image: extra.image } : {}) };
  fs.writeFileSync(`${target}.json`, JSON.stringify(meta, null, 2));
  pruneSnapshots(dir, keep);
  return meta;
}

/** Copies a database file that no running server has open (the update helper, while the app is stopped). */
export function snapshotFile(dbFile: string, reason: SnapshotReason, extra: { image?: string } = {}, keep = KEEP_SNAPSHOTS): SnapshotMeta | undefined {
  if (!fs.existsSync(dbFile)) return undefined;
  const db = new DatabaseSync(dbFile);
  try {
    return snapshotOf(db, dbFile, reason, extra, keep);
  } finally {
    db.close();
  }
}

/** Newest first. Files without a readable description are skipped. */
export function listSnapshots(dir: string): SnapshotMeta[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const list: SnapshotMeta[] = [];
  for (const f of files) {
    if (!NAME.test(f)) continue;
    try {
      const meta = JSON.parse(fs.readFileSync(path.join(dir, `${f}.json`), "utf8")) as SnapshotMeta;
      if (meta.name === f) list.push(meta);
    } catch {}
  }
  return list.sort((a, b) => b.at.localeCompare(a.at) || b.name.localeCompare(a.name));
}

/** Keeps the newest `keep`, and in any case the newest one taken at an update (the way back). */
function pruneSnapshots(dir: string, keep: number) {
  const all = listSnapshots(dir);
  const lastUpdate = all.find((s) => s.reason === "update");
  for (const old of all.slice(keep)) {
    if (old === lastUpdate) continue;
    for (const f of [old.name, `${old.name}.json`]) fs.rmSync(path.join(dir, f), { force: true });
  }
}

/** The copy taken when the given image was left by an update, if it is still there. */
export function snapshotForImage(dir: string, image: string): SnapshotMeta | undefined {
  return listSnapshots(dir).find((s) => s.reason === "update" && s.image === image);
}

/** Puts a copy in place of the database. Only while no server has the database open. */
export function restoreSnapshot(dbFile: string, name: string): void {
  if (!NAME.test(name)) throw new Error(`not a snapshot: ${name}`);
  const source = path.join(snapshotDir(dbFile), name);
  if (!fs.existsSync(source)) throw new Error(`snapshot missing: ${name}`);
  const tmp = `${dbFile}.restore.tmp`;
  fs.copyFileSync(source, tmp);
  for (const suffix of ["-wal", "-shm"]) fs.rmSync(dbFile + suffix, { force: true });
  fs.renameSync(tmp, dbFile);
}
