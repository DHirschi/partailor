/**
 * Backup file of the whole library: profiles, parts with every version (code, values, profile,
 * conversation, preview image, note), print feedback, ratings of test pieces, the user's own printers, materials and OpenSCAD libraries, and the print costs. Secrets (API key, password) are not part
 * of it. Restoring adds what is missing and never overwrites: a part or profile whose id exists stays.
 * The file format and its checks live in @partailor/core, so a browser-only library reads the same files.
 */
import { BACKUP_FORMAT, BACKUP_VERSION, materialKey, parseBackup, scadLibKey, type Backup, type BackupFeedback, type FitProfile, type RestoreResult } from "@partailor/core";
import type { Store } from "./store.js";

export { BACKUP_FORMAT, BACKUP_VERSION } from "@partailor/core";
export type { Backup, BackupFeedback, BackupPart, BackupVersion, RestoreResult } from "@partailor/core";

export function exportBackup(store: Store): Backup {
  const db = store.db;
  const costs = store.getCosts();
  const parts = db.prepare("SELECT id, name, tags, created_at, updated_at FROM parts ORDER BY created_at, rowid").all() as Record<string, string>[];
  const versionsOf = db.prepare("SELECT n, code, params, profile, chat, thumbnail, note, created_at FROM versions WHERE part_id = ? ORDER BY n");
  const feedbackOf = db.prepare("SELECT version, rating, mate, fit, severity, note, created_at FROM feedback WHERE part_id = ? ORDER BY id");
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    profiles: store.listProfiles(),
    printers: store.listPrinters(),
    materials: store.listMaterials(),
    scadLibs: store.scadLibs(),
    probeRatings: store.probeRatings(),
    ...(costs.updatedAt && { costs }),
    parts: parts.map((p) => {
      const feedback = feedbackOf.all(p.id!) as Record<string, string | number | null>[];
      return {
        id: p.id!,
        name: p.name!,
        tags: JSON.parse(p.tags!) as string[],
        createdAt: p.created_at!,
        updatedAt: p.updated_at!,
        versions: (versionsOf.all(p.id!) as Record<string, unknown>[]).map((v) => ({
          n: v.n as number,
          code: v.code as string,
          values: JSON.parse(v.params as string) as Record<string, unknown>,
          profile: JSON.parse(v.profile as string) as FitProfile,
          chat: v.chat === null ? null : JSON.parse(v.chat as string),
          thumbnail: v.thumbnail ? `data:image/png;base64,${Buffer.from(v.thumbnail as Uint8Array).toString("base64")}` : null,
          note: (v.note as string | null) ?? null,
          createdAt: v.created_at as string,
          feedback: feedback
            .filter((f) => f.version === v.n)
            .map(
              (f) =>
                ({
                  rating: f.rating,
                  mate: f.mate,
                  fit: f.fit,
                  severity: f.severity,
                  note: f.note,
                  createdAt: f.created_at,
                }) as BackupFeedback,
            ),
        })),
      };
    }),
  };
}

/** Checks the whole file first, then adds everything missing in one transaction. */
export function restoreBackup(store: Store, input: unknown): RestoreResult {
  const { profiles, parts, printers, materials, scadLibs, probeRatings, costs } = parseBackup(input);

  const db = store.db;
  const result: RestoreResult = { profilesAdded: 0, profilesKept: 0, partsAdded: 0, partsKept: 0, printersAdded: 0, printersKept: 0, materialsAdded: 0, materialsKept: 0, scadLibsAdded: 0, scadLibsKept: 0, probeRatingsAdded: 0, probeRatingsKept: 0, costsAdded: false };
  db.exec("BEGIN");
  try {
    if (costs) {
      const c = { ...costs, updatedAt: costs.updatedAt ?? new Date().toISOString() };
      result.costsAdded = db.prepare("INSERT INTO settings (key, data, updated_at) VALUES ('costs', ?, ?) ON CONFLICT(key) DO NOTHING").run(JSON.stringify(c), c.updatedAt).changes > 0;
    }
    for (const p of printers) {
      if (db.prepare("INSERT INTO printers (name, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(name) DO NOTHING").run(p.name, JSON.stringify(p), p.updatedAt!).changes) result.printersAdded++;
      else result.printersKept++;
    }
    for (const m of materials) {
      if (db.prepare("INSERT INTO materials (key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING").run(materialKey(m.name), JSON.stringify(m), m.updatedAt!).changes) result.materialsAdded++;
      else result.materialsKept++;
    }
    for (const l of scadLibs) {
      if (db.prepare("INSERT INTO scad_libs (key, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING").run(scadLibKey(l.name), JSON.stringify(l), l.updatedAt!).changes) result.scadLibsAdded++;
      else result.scadLibsKept++;
    }
    for (const r of probeRatings) {
      if (store.insertProbeRating(r)) result.probeRatingsAdded++;
      else result.probeRatingsKept++;
    }
    for (const p of profiles) {
      const added = db.prepare("INSERT INTO profiles (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING").run(p.id, JSON.stringify(p), new Date().toISOString()).changes;
      if (added) result.profilesAdded++;
      else result.profilesKept++;
    }
    const insertPart = db.prepare("INSERT INTO parts (id, name, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING");
    const insertVersion = db.prepare(
      "INSERT INTO versions (part_id, n, code, params, profile, material, chat, thumbnail, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const insertFeedback = db.prepare(
      "INSERT INTO feedback (part_id, version, rating, mate, fit, severity, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const ratings: { part: string; version: number; f: BackupFeedback }[] = [];
    for (const p of parts) {
      if (!insertPart.run(p.id, p.name, JSON.stringify(p.tags ?? []), p.createdAt, p.updatedAt).changes) {
        result.partsKept++;
        continue;
      }
      for (const v of p.versions) {
        const thumb = v.thumbnail ? Buffer.from(v.thumbnail.slice(v.thumbnail.indexOf(",") + 1), "base64") : null;
        insertVersion.run(p.id, v.n, v.code, JSON.stringify(v.values), JSON.stringify(v.profile), v.profile.material, v.chat == null ? null : JSON.stringify(v.chat), thumb, v.note, v.createdAt);
        for (const f of v.feedback) ratings.push({ part: p.id, version: v.n, f });
      }
      result.partsAdded++;
    }
    // Ratings are read in the order they were stored, so all of them go in by time.
    ratings.sort((a, b) => Date.parse(a.f.createdAt) - Date.parse(b.f.createdAt));
    for (const { part, version, f } of ratings) insertFeedback.run(part, version, f.rating, f.mate, f.fit, f.severity, f.note, f.createdAt);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return result;
}
