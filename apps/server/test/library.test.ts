import { defaultProfile } from "@partailor/core";
import type { FastifyInstance } from "fastify";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import { Store } from "../src/library/store.js";

const PLA = defaultProfile("PLA");
const PETG = defaultProfile("PETG");
// 1×1 transparent PNG
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const v = (code = "cube(10);", extra = {}) => ({ code, values: { w: 10 }, profile: PLA, ...extra });

describe("Store", () => {
  let store: Store;
  beforeEach(() => (store = new Store(":memory:")));
  afterEach(() => store.close());

  it("numbers versions per part and lists the newest part first", () => {
    const a = store.createPart("Rohrhalter", v());
    expect(a.n).toBe(1);
    expect(store.addVersion(a.id, v("cube(12);", { profile: PETG, chat: { history: [1] } }))).toBe(2);
    const b = store.createPart("Deckel", v());
    const list = store.listParts();
    expect(list.map((p) => p.name)).toEqual(["Deckel", "Rohrhalter"]);
    expect(list[1]).toMatchObject({ versions: 2, latest: { n: 2, material: "PETG" }, lastRating: null });
    expect(store.listParts("rohr").map((p) => p.id)).toEqual([a.id]);
    expect(store.listParts("%")).toEqual([]);

    const v2 = store.getVersion(a.id, 2)!;
    expect(v2).toMatchObject({ code: "cube(12);", values: { w: 10 }, material: "PETG", chat: { history: [1] }, calibrated: "none" });
    expect(store.getVersion(a.id, 1)!.chat).toBeNull();
    expect(store.getPart(b.id)!.history.map((h) => h.n)).toEqual([1]);
  });

  it("stores feedback per version and cascades deletes", () => {
    const { id } = store.createPart("Halter", v());
    store.addVersion(id, v());
    store.addFeedback(id, 1, { rating: "tight", note: "Rohr geht nicht rein" });
    store.addFeedback(id, 2, { rating: "fits" });
    expect(store.addFeedback(id, 3, { rating: "fits" })).toBeUndefined();
    expect(() => store.addFeedback(id, 1, { rating: "great" })).toThrow(/rating/);
    expect(() => store.addFeedback(id, 1, { rating: "tight", mate: "external" })).toThrow(/together/);
    expect(() => store.addFeedback(id, 1, { rating: "tight", mate: "external", fit: "snug" })).toThrow(/fit/);
    expect(() => store.addFeedback(id, 1, { rating: "tight", severity: 3 })).toThrow(/severity/);

    const part = store.getPart(id)!;
    expect(part.lastRating).toBe("fits");
    expect(part.history.find((h) => h.n === 1)!.feedback).toMatchObject([{ rating: "tight", note: "Rohr geht nicht rein" }]);

    expect(store.deletePart(id)).toBe(true);
    expect(store.getPart(id)).toBeUndefined();
    expect(store.db.prepare("SELECT COUNT(*) AS c FROM versions").get()).toEqual({ c: 0 });
    expect(store.db.prepare("SELECT COUNT(*) AS c FROM feedback").get()).toEqual({ c: 0 });
  });

  it("validates input", () => {
    expect(() => store.createPart("", v())).toThrow(/name/);
    expect(() => store.createPart("x", v(""))).toThrow(/code/);
    expect(() => store.createPart("x", v("cube(1);", { profile: { ...PLA, printed: { loose: 0.1, slide: 0.2, press: 0.3 } } }))).toThrow(
      /loose > slide > press/,
    );
    expect(() => store.createPart("x", v("cube(1);", { thumbnail: "data:image/gif;base64,AAAA" }))).toThrow(/PNG/);
    expect(store.listParts()).toEqual([]);
  });

  it("lists fit feedback per profile with the clearance it was printed with", () => {
    const { id } = store.createPart("Halter", v());
    store.addVersion(id, v("cube(1);", { profile: { ...PLA, external: { loose: 0.5, slide: 0.3, press: 0.05 } } }));
    store.addVersion(id, v("cube(1);", { profile: PETG }));
    store.addFeedback(id, 1, { rating: "tight", mate: "external", fit: "slide", severity: 2 });
    store.addFeedback(id, 2, { rating: "fits", mate: "external", fit: "slide" });
    store.addFeedback(id, 2, { rating: "loose" }); // overall, no fit
    store.addFeedback(id, 3, { rating: "tight", mate: "printed", fit: "press" });
    expect(store.profileFeedback(PLA.id).map((f) => [f.version, f.rating, f.fit, f.severity, f.clearance])).toEqual([
      [1, "tight", "slide", 2, 0.25],
      [2, "fits", "slide", 1, 0.3],
    ]);
    expect(store.profileFeedback(PETG.id)).toMatchObject([{ partName: "Halter", mate: "printed", fit: "press", clearance: PETG.printed.press }]);
  });

  it("migrates a version-1 database", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-mig-"));
    const file = path.join(dir, "old.db");
    const s1 = new Store(file);
    const { id } = s1.createPart("Alt", v());
    s1.addFeedback(id, 1, { rating: "fits" });
    // roll back to the v1 schema of the feedback table
    s1.db.exec(`CREATE TABLE fb1 AS SELECT id, part_id, version, rating, note, created_at FROM feedback;
      DROP TABLE feedback; ALTER TABLE fb1 RENAME TO feedback;
      ALTER TABLE parts DROP COLUMN tags; DROP TABLE printers; DROP TABLE settings; DROP TABLE materials; DROP TABLE scad_libs; DROP TABLE probe_ratings; PRAGMA user_version = 1;`);
    s1.close();
    const s2 = new Store(file);
    expect(s2.getPart(id)!.history[0]!.feedback).toMatchObject([{ rating: "fits", mate: null, fit: null, severity: 1 }]);
    expect(s2.getPart(id)!.tags).toEqual([]);
    expect(s2.setTags(id, ["Alt"])).toBe(true);
    expect(s2.listParts("alt")[0]!.tags).toEqual(["Alt"]);
    expect(s2.listPrinters()).toEqual([]);
    expect(s2.putPrinter({ name: "Ender 5", volume: [220, 220, 300], speed: "slow" }).name).toBe("Ender 5");
    expect(s2.listMaterials()).toEqual([]);
    expect(s2.putMaterial({ name: "PETG-CF", base: "PETG" }).name).toBe("PETG-CF");
    expect(s2.getCosts()).toEqual({ currency: "€", perKg: {} });
    expect(s2.putCosts({ perKg: { PLA: 20 } }).perKg.PLA).toBe(20);
    s2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("keeps every rating when the ratings table learns about threads (version 5 to 6)", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-mig-"));
    const file = path.join(dir, "old.db");
    const s1 = new Store(file);
    const { id } = s1.createPart("Alt", v());
    s1.db.exec(`DROP TABLE feedback;
      CREATE TABLE feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT, part_id TEXT NOT NULL, version INTEGER NOT NULL,
        rating TEXT NOT NULL CHECK (rating IN ('fits', 'tight', 'loose')), note TEXT, created_at TEXT NOT NULL,
        mate TEXT CHECK (mate IN ('external', 'printed')), fit TEXT CHECK (fit IN ('loose', 'slide', 'press')),
        severity INTEGER NOT NULL DEFAULT 1 CHECK (severity IN (1, 2)),
        FOREIGN KEY (part_id, version) REFERENCES versions(part_id, n) ON DELETE CASCADE);
      DROP TABLE materials; DROP TABLE scad_libs; DROP TABLE probe_ratings; PRAGMA user_version = 5;`);
    s1.addFeedback(id, 1, { rating: "fits", note: "gut" });
    s1.addFeedback(id, 1, { rating: "tight", mate: "printed", fit: "slide", severity: 2 });
    const before = s1.getPart(id)!.history[0]!.feedback;
    expect(() => s1.addFeedback(id, 1, { rating: "tight", mate: "thread", fit: "slide" })).toThrow();
    s1.close();
    const s2 = new Store(file);
    expect(s2.getPart(id)!.history[0]!.feedback).toEqual(before);
    const added = s2.addFeedback(id, 1, { rating: "tight", mate: "thread", fit: "slide" })!;
    expect(added.id).toBeGreaterThan(before.at(-1)!.id);
    // The ratings still belong to their part.
    s2.db.prepare("DELETE FROM parts WHERE id = ?").run(id);
    expect(s2.db.prepare("SELECT COUNT(*) AS n FROM feedback").get()).toEqual({ n: 0 });
    s2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("upserts profiles and drops unknown fields", () => {
    store.putProfile({ ...PLA, extra: "x" });
    store.putProfile({ ...PLA, holeComp: 0.2, calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } });
    expect(store.listProfiles()).toEqual([{ ...PLA, holeComp: 0.2, calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } }]);
    expect(store.deleteProfile(PLA.id)).toBe(true);
    expect(store.listProfiles()).toEqual([]);
  });

  it("keeps data across reopening the file", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-db-"));
    const file = path.join(dir, "sub", "partailor.db");
    const s1 = new Store(file);
    const { id } = s1.createPart("Persistiert", v());
    s1.close();
    const s2 = new Store(file);
    expect(s2.getPart(id)!.name).toBe("Persistiert");
    s2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("library file from before the rename", () => {
  it("moves print2fit.db to partailor.db once", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "p2f-legacy-"));
    const saved = process.env.PARTAILOR_DATA_DIR;
    process.env.PARTAILOR_DATA_DIR = dir;
    try {
      const old = new Store(path.join(dir, "print2fit.db"));
      old.createPart("Alt", v());
      old.close();
      const app = await buildApp({ logLevel: "silent" });
      const parts = (await app.inject({ method: "GET", url: "/api/parts" })).json<{ name: string }[]>();
      await app.close();
      expect(parts.map((p) => p.name)).toEqual(["Alt"]);
      expect(fs.existsSync(path.join(dir, "print2fit.db"))).toBe(false);
      expect(fs.existsSync(path.join(dir, "partailor.db"))).toBe(true);
    } finally {
      process.env.PARTAILOR_DATA_DIR = saved;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("library routes", () => {
  let app: FastifyInstance;
  beforeEach(async () => (app = await buildApp({ logLevel: "silent", dbFile: ":memory:" })));
  afterEach(() => app.close());

  it("creates, versions, reads and deletes a part", async () => {
    const created = await app.inject({ method: "POST", url: "/api/parts", payload: { name: "Halter", ...v(), thumbnail: PNG } });
    expect(created.statusCode).toBe(201);
    const { id } = created.json<{ id: string }>();

    const added = await app.inject({ method: "POST", url: `/api/parts/${id}/versions`, payload: v("cube(20);", { note: "breiter" }) });
    expect(added.json()).toEqual({ id, n: 2 });

    const part = (await app.inject(`/api/parts/${id}`)).json<{ history: { n: number; note: string | null; hasThumbnail: boolean }[] }>();
    expect(part.history.map((h) => [h.n, h.note, h.hasThumbnail])).toEqual([[2, "breiter", false], [1, null, true]]);

    const thumb = await app.inject(`/api/parts/${id}/versions/1/thumbnail.png`);
    expect(thumb.headers["content-type"]).toBe("image/png");
    expect(thumb.rawPayload.subarray(1, 4).toString()).toBe("PNG");
    expect((await app.inject(`/api/parts/${id}/versions/2/thumbnail.png`)).statusCode).toBe(404);

    const ver = await app.inject(`/api/parts/${id}/versions/2`);
    expect(ver.json()).toMatchObject({ n: 2, code: "cube(20);" });
    expect((await app.inject(`/api/parts/${id}/versions/abc`)).statusCode).toBe(404);

    const renamed = await app.inject({ method: "PATCH", url: `/api/parts/${id}`, payload: { name: "Rohrhalter" } });
    expect(renamed.json()).toMatchObject({ name: "Rohrhalter" });
    // A bad tag list changes nothing, also not the name sent with it.
    const half = await app.inject({ method: "PATCH", url: `/api/parts/${id}`, payload: { name: "Anders", tags: ["x".repeat(31)] } });
    expect(half.statusCode).toBe(400);
    expect((await app.inject(`/api/parts/${id}`)).json()).toMatchObject({ name: "Rohrhalter" });
    const both = await app.inject({ method: "PATCH", url: `/api/parts/${id}`, payload: { name: " Rohrhalter 2 ", tags: ["Garten"] } });
    expect(both.json()).toMatchObject({ name: "Rohrhalter 2", tags: ["Garten"] });
    const badName = await app.inject({ method: "PATCH", url: `/api/parts/${id}`, payload: { name: " ", tags: ["Küche"] } });
    expect(badName.statusCode).toBe(400);
    expect((await app.inject(`/api/parts/${id}`)).json()).toMatchObject({ name: "Rohrhalter 2", tags: ["Garten"] });
    expect((await app.inject({ method: "PATCH", url: "/api/parts/nope", payload: { name: "x" } })).statusCode).toBe(404);

    const fb = await app.inject({ method: "POST", url: `/api/parts/${id}/versions/2/feedback`, payload: { rating: "loose", mate: "external", fit: "slide" } });
    const pf = await app.inject(`/api/profiles/${encodeURIComponent(PLA.id)}/feedback`);
    expect(pf.json()).toMatchObject([{ partId: id, version: 2, rating: "loose", fit: "slide", clearance: PLA.external.slide }]);
    expect(fb.statusCode).toBe(201);
    expect((await app.inject("/api/parts")).json()).toMatchObject([{ id, lastRating: "loose" }]);
    const fid = fb.json<{ id: number }>().id;
    expect((await app.inject({ method: "DELETE", url: `/api/parts/${id}/feedback/${fid}` })).statusCode).toBe(204);

    expect((await app.inject({ method: "DELETE", url: `/api/parts/${id}` })).statusCode).toBe(204);
    expect((await app.inject(`/api/parts/${id}`)).statusCode).toBe(404);
  });

  it("rejects invalid input with 400 and unknown parts with 404", async () => {
    const bad = await app.inject({ method: "POST", url: "/api/parts", payload: { name: "x", code: "cube(1);", values: {}, profile: { id: "x" } } });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ error: "invalid" });
    expect((await app.inject({ method: "POST", url: "/api/parts/nope/versions", payload: v() })).statusCode).toBe(404);
    expect((await app.inject({ method: "POST", url: "/api/parts/nope/versions/1/feedback", payload: { rating: "fits" } })).statusCode).toBe(404);
  });

  it("passes the self-test (OpenSCAD, libraries, preview)", async () => {
    const res = await app.inject("/api/selftest");
    expect(res.json()).toMatchObject({ ok: true, size: [20, 20, 6] });
  }, 60_000);

  it("stores profiles", async () => {
    expect((await app.inject("/api/profiles")).json()).toEqual([]);
    const put = await app.inject({ method: "PUT", url: `/api/profiles/${encodeURIComponent(PLA.id)}`, payload: PLA });
    expect(put.json()).toEqual(PLA);
    expect((await app.inject({ method: "PUT", url: "/api/profiles/other", payload: PLA })).statusCode).toBe(400);
    expect((await app.inject("/api/profiles")).json()).toEqual([PLA]);
    expect((await app.inject({ method: "DELETE", url: `/api/profiles/${encodeURIComponent(PLA.id)}` })).statusCode).toBe(204);
  });

  it("stores ratings of test pieces with the profile", async () => {
    const url = `/api/profiles/${encodeURIComponent(PLA.id)}/probe-ratings`;
    const ring = { kind: "round", size: [22], fit: "press", mate: "external", clearance: 0.05, rating: "tight" };
    const res = await app.inject({ method: "POST", url, payload: ring });
    expect(res.statusCode).toBe(201);
    expect((await app.inject({ url })).json()).toEqual([res.json()]);
    expect((await app.inject({ method: "POST", url, payload: { ...ring, size: "22" } })).statusCode).toBe(400);
    expect((await app.inject({ method: "POST", url })).statusCode).toBe(400);
    const one = `/api/probe-ratings/${res.json().id}`;
    expect((await app.inject({ method: "DELETE", url: one })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url: one })).statusCode).toBe(404);
    expect((await app.inject({ url })).json()).toEqual([]);
  });

  it("stores print costs", async () => {
    expect((await app.inject("/api/costs")).json()).toEqual({ currency: "€", perKg: {} });
    const put = await app.inject({ method: "PUT", url: "/api/costs", payload: { currency: "€", perKg: { PLA: 20 }, perKwh: 0.35 } });
    expect(put.json()).toMatchObject({ perKg: { PLA: 20 }, perKwh: 0.35 });
    expect((await app.inject({ method: "PUT", url: "/api/costs", payload: { perKwh: -1 } })).statusCode).toBe(400);
    expect((await app.inject("/api/costs")).json()).toMatchObject({ perKwh: 0.35 });
  });
});
