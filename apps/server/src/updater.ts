/**
 * Entry point of the update helper container started by the "Update" button:
 *   node dist/updater.js <container id> [successor spec, base64 JSON]
 * It replaces that container with one from the freshly pulled image and
 * writes the outcome to /data/update-result.json for the new server to report.
 */
import fs from "node:fs";
import path from "node:path";
import { Docker } from "./system/docker.js";
import { libraryFile } from "./library/file.js";
import { recreate, type SuccessorSpec } from "./system/recreate.js";
import { restoreSnapshot, snapshotFile, type SnapshotMeta } from "./system/snapshots.js";

const [containerId, encodedSpec] = process.argv.slice(2);
if (!containerId) {
  console.error("Usage: node dist/updater.js <container id>");
  process.exit(2);
}

const spec = encodedSpec ? (JSON.parse(Buffer.from(encodedSpec, "base64").toString("utf8")) as SuccessorSpec) : undefined;
const dir = process.env.PARTAILOR_DATA_DIR ?? process.env.PRINT2FIT_DATA_DIR ?? "/data";
const log = (s: string) => console.log(`[updater] ${s}`);
// While the app is stopped: a copy of the database, and when going back with the data, the copy from before the update.
let before: SnapshotMeta | undefined;
const hooks = {
  stopped: (old: { Image: string }) => {
    const db = libraryFile(dir);
    before = snapshotFile(db, spec?.rollback ? "rollback" : "update", { image: old.Image });
    if (before) log(`copied the database to snapshots/${before.name}`);
    if (spec?.restore) {
      restoreSnapshot(db, spec.restore);
      log(`put back snapshots/${spec.restore}`);
    }
  },
  failed: () => {
    if (spec?.restore && before) restoreSnapshot(libraryFile(dir), before.name);
  },
};
const result = await recreate(new Docker(), containerId, spec, log, hooks).catch((e: Error) => ({
  ok: false,
  at: new Date().toISOString(),
  message: e.message,
}));
log(JSON.stringify(result));
try {
  fs.writeFileSync(path.join(dir, "update-result.json"), JSON.stringify(result));
} catch {}
process.exitCode = result.ok ? 0 : 1;
