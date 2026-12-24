/**
 * Routes for keeping the data safe: the backup files on the server (nightly and before going back) and
 * "back to the previous version" with or without the database copy taken at the last update.
 */
import fs from "node:fs";
import type { FastifyInstance } from "fastify";
import { restoreBackup } from "./library/backup.js";
import { backupDir, backupPath, listBackups, scheduleNightly, writeBackup } from "./library/backups.js";
import type { Store } from "./library/store.js";
import { readSettings, writeSettings } from "./settings.js";
import { snapshotDir, snapshotForImage } from "./system/snapshots.js";
import type { UpdateStatus, Updater } from "./system/update.js";

export interface RollbackInfo {
  /** Version info of the image the last update left behind. */
  commit?: string;
  built?: string;
  /** When the database copy from before that update was taken; absent when there is none. */
  snapshotAt?: string;
  /** Whether the database changed its structure since then: going back then needs the copy. */
  migrated: boolean;
}

export function rollbackInfo(store: Store, update: UpdateStatus): RollbackInfo | undefined {
  const prev = update.previous;
  if (!update.supported || !prev || store.file === ":memory:") return undefined;
  const snap = snapshotForImage(snapshotDir(store.file), prev.image);
  return {
    ...(prev.commit ? { commit: prev.commit } : {}),
    ...(prev.built ? { built: prev.built } : {}),
    ...(snap ? { snapshotAt: snap.at } : {}),
    migrated: snap ? snap.schema !== store.schemaVersion() : false,
  };
}

export async function registerSafetyRoutes(app: FastifyInstance, store: Store, updater: Updater) {
  const dir = store.file === ":memory:" ? undefined : backupDir(store.file);
  const enabled = () => readSettings().dailyBackups !== false;

  if (dir) {
    const stop = scheduleNightly(() => {
      if (!enabled()) return;
      try {
        const b = writeBackup(store, dir, "daily");
        app.log.info(b ? `nightly backup ${b.name}` : "nightly backup skipped: nothing changed");
      } catch (e) {
        app.log.error(e, "nightly backup failed");
      }
    });
    app.addHook("onClose", async () => stop());
  }

  app.get("/api/backups", async () => ({ available: !!dir, enabled: enabled(), backups: dir ? listBackups(dir) : [] }));
  app.put<{ Body: { enabled?: unknown } }>("/api/backups/settings", async (req, reply) => {
    if (typeof req.body?.enabled !== "boolean") return reply.code(400).send({ error: "invalid_enabled" });
    writeSettings({ ...readSettings(), dailyBackups: req.body.enabled });
    return { available: !!dir, enabled: enabled(), backups: dir ? listBackups(dir) : [] };
  });
  app.get<{ Params: { name: string } }>("/api/backups/:name", async (req, reply) => {
    const file = dir && backupPath(dir, req.params.name);
    if (!file) return reply.code(404).send({ error: "not_found" });
    return reply
      .header("Content-Type", "application/json")
      .header("Content-Disposition", `attachment; filename="${req.params.name}"`)
      .send(fs.createReadStream(file));
  });
  app.post<{ Params: { name: string } }>("/api/backups/:name/restore", async (req, reply) => {
    const file = dir && backupPath(dir, req.params.name);
    if (!file) return reply.code(404).send({ error: "not_found" });
    let content: unknown;
    try {
      content = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      return reply.code(400).send({ error: "invalid", message: "not a Partailor backup file" });
    }
    return restoreBackup(store, content);
  });

  // Going back gives control over Docker on the host like the update, so it also needs a password.
  app.post<{ Body: { restoreData?: unknown } }>("/api/system/rollback", async (req, reply) => {
    if (!readSettings().passwordHash) return reply.code(409).send({ error: "password_required" });
    const status = await updater.status();
    const info = rollbackInfo(store, status);
    if (!info) return reply.code(409).send({ error: "no_previous_version" });
    const restoreData = req.body?.restoreData === true;
    if (restoreData && !info.snapshotAt) return reply.code(409).send({ error: "no_snapshot" });
    if (!restoreData && info.migrated) return reply.code(409).send({ error: "data_must_go_back" });
    // What going back replaces stays as a backup file (restoring it in the older version only adds).
    const saved = dir ? writeBackup(store, dir, "before-rollback") : undefined;
    const snap = restoreData ? snapshotForImage(snapshotDir(store.file), status.previous!.image) : undefined;
    try {
      await updater.rollback(snap?.name);
    } catch (e) {
      return reply.code(500).send({ error: "rollback_failed", message: (e as Error).message });
    }
    return reply.code(202).send({ ok: true, ...(saved ? { backup: saved.name } : {}) });
  });
}
