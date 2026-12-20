/**
 * Backup files kept on the server, in <data>/backups/, in the same format as ⚙︎ → Backup:
 *  - nightly at 3:00 (server time), only when the library changed since the last one; the newest KEEP_DAILY stay;
 *  - one before "back to the previous version", with the state that going back would replace.
 * ⚙︎ lists them; each can be downloaded or restored (restoring only adds, as always).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { exportBackup } from "./backup.js";
import type { Store } from "./store.js";

export const KEEP_DAILY = 7;
export const BACKUP_HOUR = 3;

export type BackupKind = "daily" | "before-rollback";

export interface StoredBackup {
  name: string;
  kind: BackupKind;
  at: string;
  size: number;
}

const NAME = /^partailor-(daily|before-rollback)-[0-9TZ-]+\.json$/;
const LAST_HASH = ".last-daily";

export const backupDir = (dbFile: string) => path.join(path.dirname(dbFile), "backups");

/** Fingerprint of the library's content, without the export time. */
function fingerprint(backup: ReturnType<typeof exportBackup>): string {
  const { exportedAt: _at, ...content } = backup;
  return crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

/** Writes a backup file. A nightly one is skipped (undefined) when nothing changed since the last. */
export function writeBackup(store: Store, dir: string, kind: BackupKind, now = new Date()): StoredBackup | undefined {
  const backup = exportBackup(store);
  const hash = fingerprint(backup);
  fs.mkdirSync(dir, { recursive: true });
  const hashFile = path.join(dir, LAST_HASH);
  if (kind === "daily") {
    let last = "";
    try {
      last = fs.readFileSync(hashFile, "utf8").trim();
    } catch {}
    if (last === hash && listBackups(dir).some((b) => b.kind === "daily")) return undefined;
  }
  const name = `partailor-${kind}-${now.toISOString().replace(/[:.]/g, "-")}.json`;
  const file = path.join(dir, name);
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(backup));
  fs.renameSync(tmp, file);
  if (kind === "daily") {
    fs.writeFileSync(hashFile, hash);
    for (const old of listBackups(dir).filter((b) => b.kind === "daily").slice(KEEP_DAILY)) fs.rmSync(path.join(dir, old.name), { force: true });
  }
  return { name, kind, at: now.toISOString(), size: fs.statSync(file).size };
}

const stamp = (name: string) => name.replace(/^partailor-(daily|before-rollback)-/, "");

/** Newest first. */
export function listBackups(dir: string): StoredBackup[] {
  let files: string[];
  try {
    files = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return files
    .filter((f) => NAME.test(f))
    .map((name) => {
      const kind: BackupKind = name.startsWith("partailor-daily-") ? "daily" : "before-rollback";
      const at = stamp(name).replace(/\.json$/, "").replace(/^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)-(\d{3})Z$/, "$1T$2:$3:$4.$5Z");
      return { name, kind, at, size: fs.statSync(path.join(dir, name)).size };
    })
    .sort((a, b) => stamp(b.name).localeCompare(stamp(a.name)));
}

/** The path of a listed backup file, or undefined for any other name. */
export function backupPath(dir: string, name: string): string | undefined {
  if (!NAME.test(name)) return undefined;
  const file = path.join(dir, name);
  return fs.existsSync(file) ? file : undefined;
}

/** Milliseconds until the next BACKUP_HOUR o'clock in the server's time zone. */
export function msUntilNextRun(now = new Date(), hour = BACKUP_HOUR): number {
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

/** Runs `job` every night at BACKUP_HOUR; returns a function that stops it. */
export function scheduleNightly(job: () => void): () => void {
  let timer: NodeJS.Timeout;
  const arm = () => {
    timer = setTimeout(() => {
      try {
        job();
      } finally {
        arm();
      }
    }, msUntilNextRun());
    timer.unref();
  };
  arm();
  return () => clearTimeout(timer);
}
