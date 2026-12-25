import { defaultProfile } from "@partailor/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { exportBackup, restoreBackup } from "../src/library/backup.js";
import { Store } from "../src/library/store.js";

const PLA = defaultProfile("PLA");
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("backup", () => {
  let a: Store;
  let b: Store;
  beforeEach(() => {
    a = new Store(":memory:");
    b = new Store(":memory:");
  });
  afterEach(() => {
    a.close();
    b.close();
  });

  function fill(store: Store) {
    store.putProfile({ ...PLA, printed: { ...PLA.printed, slide: 0.25 }, calibratedAt: { printed: "2026-12-01T10:00:00.000Z" } });
    const p = store.createPart("Rohrschelle", { code: "cube(10);", values: { d: 20 }, profile: PLA, chat: { entries: [{ role: "user", text: "hi" }] }, thumbnail: PNG, note: "erste" });
    store.addVersion(p.id, { code: "cube(12);", values: { d: 21 }, profile: PLA });
    store.addFeedback(p.id, 2, { rating: "tight", mate: "external", fit: "slide", severity: 2, note: "klemmt" });
    return p.id;
  }

  it("restores everything into an empty library", () => {
    const id = fill(a);
    const file = JSON.parse(JSON.stringify(exportBackup(a)));
    expect(file).toMatchObject({ format: "partailor-backup", version: 1, parts: [{ id, name: "Rohrschelle" }] });

    expect(restoreBackup(b, file)).toEqual({ profilesAdded: 1, profilesKept: 0, partsAdded: 1, partsKept: 0, printersAdded: 0, printersKept: 0, materialsAdded: 0, materialsKept: 0, scadLibsAdded: 0, scadLibsKept: 0, probeRatingsAdded: 0, probeRatingsKept: 0, costsAdded: false });
    expect(b.listProfiles()).toEqual(a.listProfiles());
    expect(b.getPart(id)).toEqual(a.getPart(id));
    expect(b.getVersion(id, 1)).toEqual(a.getVersion(id, 1));
    expect(b.getVersion(id, 2)).toEqual(a.getVersion(id, 2));
    expect(b.thumbnail(id, 1)).toEqual(a.thumbnail(id, 1));
    expect(b.profileFeedback(PLA.id)).toEqual(a.profileFeedback(PLA.id));
  });

  it("never overwrites: existing parts and profiles stay as they are", () => {
    const id = fill(a);
    const file = exportBackup(a);
    a.renamePart(id, "Umbenannt");
    a.putProfile({ ...PLA, printed: { ...PLA.printed, slide: 0.3 } });
    expect(restoreBackup(a, file)).toEqual({ profilesAdded: 0, profilesKept: 1, partsAdded: 0, partsKept: 1, printersAdded: 0, printersKept: 0, materialsAdded: 0, materialsKept: 0, scadLibsAdded: 0, scadLibsKept: 0, probeRatingsAdded: 0, probeRatingsKept: 0, costsAdded: false });
    expect(a.getPart(id)!.name).toBe("Umbenannt");
    expect(a.listProfiles()[0]!.printed.slide).toBe(0.3);
  });

  it("rejects files that are not backups, and bad parts without changing anything", () => {
    expect(() => restoreBackup(b, { hello: 1 })).toThrow(/not a Partailor backup/);
    expect(() => restoreBackup(b, { format: "partailor-backup", version: 99, profiles: [], parts: [] })).toThrow(/newer/);
    // Files written before the rename still restore.
    expect(restoreBackup(b, { format: "print2fit-backup", version: 1, profiles: [], parts: [] })).toMatchObject({ partsAdded: 0 });
    fill(a);
    const file = exportBackup(a);
    file.parts.push({ ...file.parts[0]!, id: "other", versions: [{ ...file.parts[0]!.versions[0]!, code: "" }] });
    expect(() => restoreBackup(b, file)).toThrow(/version 1: code required/);
    expect(b.listParts()).toEqual([]);
    expect(b.listProfiles()).toEqual([]);
  });
});

describe("backup routes", () => {
  it("downloads a dated file and restores it; bad files are a 400", async () => {
    const { buildApp } = await import("../src/app.js");
    const src = await buildApp({ logLevel: "silent", dbFile: ":memory:" });
    const dst = await buildApp({ logLevel: "silent", dbFile: ":memory:" });
    await src.inject({ method: "POST", url: "/api/parts", payload: { name: "Haken", code: "cube(5);", values: {}, profile: PLA } });
    const res = await src.inject("/api/backup");
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-disposition"]).toMatch(/attachment; filename="partailor-backup-\d{4}-\d{2}-\d{2}\.json"/);
    const restored = await dst.inject({ method: "POST", url: "/api/backup", payload: res.json() });
    expect(restored.json()).toEqual({ profilesAdded: 0, profilesKept: 0, partsAdded: 1, partsKept: 0, printersAdded: 0, printersKept: 0, materialsAdded: 0, materialsKept: 0, scadLibsAdded: 0, scadLibsKept: 0, probeRatingsAdded: 0, probeRatingsKept: 0, costsAdded: false });
    expect((await dst.inject("/api/parts")).json()).toMatchObject([{ name: "Haken" }]);
    const bad = await dst.inject({ method: "POST", url: "/api/backup", payload: { format: "nope" } });
    expect(bad.statusCode).toBe(400);
    await src.close();
    await dst.close();
  });
});
