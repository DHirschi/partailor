/**
 * Contract tests every `LibraryStore` must pass, whatever it stores into (SQLite on the server,
 * IndexedDB in the browser). Call `libraryContract` from a vitest file with a factory that returns
 * a fresh, empty store each time.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { ConflictError, type LibraryStore, type VersionInput } from "./library.js";
import { defaultProfile, undoLastChange, withHistory } from "./profile.js";

const PLA = defaultProfile("PLA");
const PETG = defaultProfile("PETG");
/** 1×1 transparent PNG. */
export const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const v = (code = "cube(10);", extra: Partial<VersionInput> = {}): VersionInput => ({ code, values: { w: 10 }, profile: PLA, ...extra });
const tick = () => new Promise((r) => setTimeout(r, 2));

export function libraryContract(name: string, make: () => Promise<LibraryStore>) {
  describe(`LibraryStore contract: ${name}`, () => {
    let store: LibraryStore;
    beforeEach(async () => {
      store = await make();
    });

    it("numbers versions per part and lists the most recently changed part first", async () => {
      const a = await store.createPart("Rohrhalter", v());
      expect(a.n).toBe(1);
      await tick();
      const b = await store.createPart("Deckel", v());
      await tick();
      expect(await store.addVersion(a.id, v("cube(12);", { profile: PETG, chat: { history: [1] } }))).toBe(2);
      expect(await store.addVersion("nope", v())).toBeUndefined();

      const list = await store.listParts();
      expect(list.map((p) => p.name)).toEqual(["Rohrhalter", "Deckel"]);
      expect(list[0]).toMatchObject({ id: a.id, versions: 2, latest: { n: 2, material: "PETG", hasThumbnail: false }, lastRating: null });
      expect((await store.listParts("ROHR")).map((p) => p.id)).toEqual([a.id]);
      expect(await store.listParts("%")).toEqual([]);
      expect(await store.listParts("_")).toEqual([]);

      const v2 = (await store.getVersion(a.id, 2))!;
      expect(v2).toMatchObject({ n: 2, code: "cube(12);", values: { w: 10 }, material: "PETG", chat: { history: [1] }, calibrated: "none", note: null });
      expect(v2.profile).toEqual(PETG);
      expect((await store.getVersion(a.id, 1))!.chat).toBeNull();
      expect(await store.getVersion(a.id, 3)).toBeUndefined();
      expect((await store.getPart(a.id))!.history.map((h) => h.n)).toEqual([2, 1]);
      expect((await store.getPart(b.id))!).toMatchObject({ name: "Deckel", versions: 1, lastRating: null });
      expect(await store.getPart("nope")).toBeUndefined();
    });

    it("lists parts changed at the same moment newest-created first", async () => {
      const ids = [];
      for (const n of ["a", "b", "c"]) ids.push((await store.createPart(n, v())).id);
      const list = await store.listParts();
      // Same millisecond or not: the last one created comes first.
      if (new Set(list.map((p) => p.updatedAt)).size === 1) expect(list.map((p) => p.id)).toEqual(ids.reverse());
    });

    it("keeps preview images and notes", async () => {
      const { id } = await store.createPart("Mit Bild", v("cube(1);", { thumbnail: TINY_PNG, note: "  erste  " }));
      await store.addVersion(id, v());
      expect(await store.thumbnail(id, 1)).toBe(TINY_PNG);
      expect(await store.thumbnail(id, 2)).toBeUndefined();
      expect(await store.thumbnail(id, 9)).toBeUndefined();
      const part = (await store.getPart(id))!;
      expect(part.history.map((h) => [h.n, h.hasThumbnail, h.note])).toEqual([[2, false, null], [1, true, "erste"]]);
      expect((await store.listParts())[0]!.latest.hasThumbnail).toBe(false);
    });

    it("validates input without storing anything", async () => {
      await expect(store.createPart("", v())).rejects.toThrow(/name/);
      await expect(store.createPart("x".repeat(121), v())).rejects.toThrow(/name/);
      await expect(store.createPart("x", v(""))).rejects.toThrow(/code/);
      await expect(store.createPart("x", { ...v(), values: [] as unknown as Record<string, unknown> })).rejects.toThrow(/values/);
      await expect(store.createPart("x", v("cube(1);", { profile: { ...PLA, printed: { loose: 0.1, slide: 0.2, press: 0.3 } } }))).rejects.toThrow(
        /loose > slide > press/,
      );
      await expect(store.createPart("x", v("cube(1);", { thumbnail: "data:image/gif;base64,AAAA" }))).rejects.toThrow(/PNG/);
      expect(await store.listParts()).toEqual([]);
    });

    it("renames and deletes parts", async () => {
      const { id } = await store.createPart("Halter", v());
      expect(await store.renamePart(id, "  Rohrhalter ")).toBe(true);
      expect((await store.getPart(id))!.name).toBe("Rohrhalter");
      await expect(store.renamePart(id, " ")).rejects.toThrow(/name/);
      expect(await store.renamePart("nope", "x")).toBe(false);
      expect(await store.deletePart(id)).toBe(true);
      expect(await store.deletePart(id)).toBe(false);
      expect(await store.getPart(id)).toBeUndefined();
      expect(await store.getVersion(id, 1)).toBeUndefined();
      expect(await store.listParts()).toEqual([]);
    });

    it("tags parts, finds them by tag and keeps the order", async () => {
      const a = await store.createPart("Halter", v());
      await tick();
      const b = await store.createPart("Deckel", v());
      expect((await store.getPart(a.id))!.tags).toEqual([]);
      expect((await store.listParts())[0]!.tags).toEqual([]);

      expect(await store.setTags(a.id, ["  Garten ", "garten", "Bad   Zimmer", "", "GARTEN"])).toBe(true);
      expect((await store.getPart(a.id))!.tags).toEqual(["Garten", "Bad Zimmer"]);
      expect(await store.setTags("nope", ["x"])).toBe(false);
      // Tagging does not count as a change: the order stays.
      expect((await store.listParts()).map((p) => p.id)).toEqual([b.id, a.id]);
      expect((await store.listParts()).find((p) => p.id === a.id)!.tags).toEqual(["Garten", "Bad Zimmer"]);

      expect((await store.listParts("gart")).map((p) => p.id)).toEqual([a.id]);
      expect((await store.listParts("deck")).map((p) => p.id)).toEqual([b.id]);
      expect(await store.listParts("%")).toEqual([]);

      await expect(store.setTags(a.id, "Garten")).rejects.toThrow();
      await expect(store.setTags(a.id, [1])).rejects.toThrow();
      await expect(store.setTags(a.id, Array.from({ length: 21 }, (_, i) => `t${i}`))).rejects.toThrow(/tags/);
      await expect(store.setTags(a.id, ["x".repeat(31)])).rejects.toThrow(/at most 30/);
      expect((await store.getPart(a.id))!.tags).toEqual(["Garten", "Bad Zimmer"]);

      expect(await store.setTags(a.id, [])).toBe(true);
      expect((await store.getPart(a.id))!.tags).toEqual([]);
    });

    it("finds umlauts in either case, and takes % and _ as they are", async () => {
      await store.createPart("Öse 100%", v());
      await store.createPart("Haken", v());
      expect((await store.listParts("öse")).map((p) => p.name)).toEqual(["Öse 100%"]);
      expect(await store.listParts("0%")).toHaveLength(1);
      expect(await store.listParts("_")).toHaveLength(0);
    });

    it("refuses wrong types with a reason", async () => {
      await expect(store.createPart("X", { ...v(), note: 5 as unknown as string })).rejects.toThrow(/note must be text/);
      await expect(store.putProfile({ ...PLA, holeComp: null })).rejects.toThrow(/holeComp/);
    });

    it("stores feedback per version and removes it with the part", async () => {
      const { id } = await store.createPart("Halter", v());
      await store.addVersion(id, v());
      const first = (await store.addFeedback(id, 1, { rating: "tight", note: " Rohr geht nicht rein " }))!;
      expect(first).toMatchObject({ version: 1, rating: "tight", mate: null, fit: null, severity: 1, note: "Rohr geht nicht rein" });
      await store.addFeedback(id, 2, { rating: "fits" });
      expect(await store.addFeedback(id, 3, { rating: "fits" })).toBeUndefined();
      await expect(store.addFeedback(id, 1, { rating: "great" })).rejects.toThrow(/rating/);
      await expect(store.addFeedback(id, 1, { rating: "tight", mate: "external" })).rejects.toThrow(/together/);
      await expect(store.addFeedback(id, 1, { rating: "tight", mate: "external", fit: "snug" })).rejects.toThrow(/fit/);
      await expect(store.addFeedback(id, 1, { rating: "tight", severity: 3 })).rejects.toThrow(/severity/);

      const part = (await store.getPart(id))!;
      expect(part.lastRating).toBe("fits");
      expect(part.history.find((h) => h.n === 1)!.feedback).toMatchObject([{ id: first.id, rating: "tight" }]);
      expect((await store.listParts())[0]!.lastRating).toBe("fits");

      expect(await store.deleteFeedback(id, first.id)).toBe(true);
      expect(await store.deleteFeedback(id, first.id)).toBe(false);
      expect((await store.getVersion(id, 1))!.feedback).toEqual([]);

      expect(await store.deletePart(id)).toBe(true);
      // A new part never sees feedback of a deleted one.
      const again = await store.createPart("Neu", v());
      expect((await store.getPart(again.id))!.history[0]!.feedback).toEqual([]);
    });

    it("lists fit feedback per profile with the clearance it was printed with", async () => {
      const { id } = await store.createPart("Halter", v());
      await store.addVersion(id, v("cube(1);", { profile: { ...PLA, external: { loose: 0.5, slide: 0.3, press: 0.05 } } }));
      await store.addVersion(id, v("cube(1);", { profile: PETG }));
      await store.addFeedback(id, 1, { rating: "tight", mate: "external", fit: "slide", severity: 2 });
      await store.addFeedback(id, 2, { rating: "fits", mate: "external", fit: "slide" });
      await store.addFeedback(id, 2, { rating: "loose" }); // overall, no fit
      await store.addFeedback(id, 3, { rating: "tight", mate: "printed", fit: "press" });
      expect((await store.profileFeedback(PLA.id)).map((f) => [f.version, f.rating, f.fit, f.severity, f.clearance])).toEqual([
        [1, "tight", "slide", 2, PLA.external.slide],
        [2, "fits", "slide", 1, 0.3],
      ]);
      expect(await store.profileFeedback(PETG.id)).toMatchObject([{ partId: id, partName: "Halter", mate: "printed", fit: "press", clearance: PETG.printed.press }]);
      expect(await store.profileFeedback("nope")).toEqual([]);
    });

    it("keeps ratings of printed threads, with the printed clearance until the thread is calibrated", async () => {
      const thread = { loose: 0.7, slide: 0.55, press: 0.3 };
      const { id } = await store.createPart("Dose", v());
      await store.addVersion(id, v("cube(1);", { profile: { ...PLA, thread } }));
      for (const n of [1, 2]) await store.addFeedback(id, n, { rating: "tight", mate: "thread", fit: "slide" });
      expect((await store.profileFeedback(PLA.id)).map((f) => [f.mate, f.clearance])).toEqual([["thread", PLA.printed.slide], ["thread", 0.55]]);
      const backup = await store.exportBackup();
      await store.deletePart(id);
      await store.restoreBackup(backup);
      expect((await store.profileFeedback(PLA.id)).map((f) => f.clearance)).toEqual([PLA.printed.slide, 0.55]);
    });

    const RING = { kind: "round", size: [22], fit: "press", mate: "external", clearance: 0.05 };

    it("keeps ratings of test pieces with the profile, without a part", async () => {
      const a = await store.addProbeRating(PLA.id, { ...RING, rating: "tight", severity: 2 });
      expect(a).toMatchObject({ ...RING, profileId: PLA.id, rating: "tight", severity: 2 });
      expect(Number.isNaN(Date.parse(a.createdAt))).toBe(false);
      await tick();
      const b = await store.addProbeRating(PLA.id, { kind: "gap", size: [], fit: "slide", mate: "thread", clearance: 0.4, rating: "fits" });
      await store.addProbeRating(PETG.id, { ...RING, rating: "loose" });
      expect(await store.probeRatings(PLA.id)).toEqual([a, b]);
      expect(await store.probeRatings("nope")).toEqual([]);
      expect(await store.listParts()).toEqual([]);

      expect(await store.deleteProbeRating(a.id)).toBe(true);
      expect(await store.deleteProbeRating(a.id)).toBe(false);
      expect(await store.probeRatings(PLA.id)).toEqual([b]);
      expect(await store.probeRatings(PETG.id)).toHaveLength(1);
    });

    it("keeps ratings of parts from other programs, with their name, also through a backup", async () => {
      const GAP = { kind: "gap", size: [], fit: "slide", mate: "printed", clearance: PLA.printed.slide, rating: "tight" };
      const named = await store.addProbeRating(PLA.id, { ...GAP, part: `  ${"Box ".repeat(40)}` });
      expect(named.part).toHaveLength(79); // cut at 80, without the space at the end
      await tick();
      const unnamed = await store.addProbeRating(PLA.id, { ...GAP, part: "" });
      expect(unnamed.part).toBe("");
      expect(await store.probeRatings(PLA.id)).toEqual([named, unnamed]);
      await expect(store.addProbeRating(PLA.id, { ...GAP, part: 5 as unknown as string })).rejects.toThrow(/part/);
      const file = await store.exportBackup();
      await store.deleteProbeRating(named.id);
      await store.deleteProbeRating(unnamed.id);
      await store.restoreBackup(file);
      expect(await store.probeRatings(PLA.id)).toEqual([named, unnamed]);
    });

    it("keeps whether a press fit still holds, what it is about too, also through a backup", async () => {
      const about = { kind: "gap", size: [], fit: "press", mate: "external", clearance: PLA.external.press, of: "part:p1|external", part: "Clamp" };
      const looser = await store.addProbeRating(PLA.id, { ...about, held: "looser" });
      expect(looser).toMatchObject({ held: "looser", of: "part:p1|external", rating: "loose", part: "Clamp" });
      const file = await store.exportBackup();
      await store.deleteProbeRating(looser.id);
      await store.restoreBackup(file);
      expect(await store.probeRatings(PLA.id)).toEqual([looser]);
      await expect(store.addProbeRating(PLA.id, { ...about, held: "maybe" })).rejects.toThrow(/held/);
      await expect(store.addProbeRating(PLA.id, { ...about, held: "yes", of: undefined })).rejects.toThrow(/of/);
    });

    it("refuses ratings of test pieces that say nothing about a fit", async () => {
      const add = (extra: object, id = PLA.id) => store.addProbeRating(id, { ...RING, rating: "fits", ...extra });
      await expect(add({ rating: "great" })).rejects.toThrow(/rating/);
      await expect(add({ fit: undefined, mate: undefined })).rejects.toThrow(/fit/);
      await expect(add({ kind: "cube" })).rejects.toThrow(/kind/);
      await expect(add({ size: [] })).rejects.toThrow(/size/);
      await expect(add({ size: [22, 5] })).rejects.toThrow(/size/);
      await expect(add({ kind: "pocket", size: [22, -5] })).rejects.toThrow(/size/);
      await expect(add({ clearance: "0.05" })).rejects.toThrow(/clearance/);
      await expect(add({ clearance: 9 })).rejects.toThrow(/clearance/);
      await expect(add({}, " ")).rejects.toThrow(/profile/);
      expect(await store.probeRatings(PLA.id)).toEqual([]);
    });

    it("keeps what a profile was before its last change", async () => {
      const calibrated = withHistory({ ...PLA, holeComp: 0.2, calibratedAt: { external: "2026-12-01T00:00:00.000Z" } }, PLA, "calibration");
      expect(await store.putProfile(calibrated)).toEqual(calibrated);
      expect(undoLastChange((await store.listProfiles())[0]!)).toEqual(PLA);
      const broken = await store.putProfile({ ...calibrated, before: { ...calibrated.before, holeComp: "x" } });
      expect(broken.before).toBeUndefined();
    });

    it("upserts profiles and drops unknown fields", async () => {
      await store.putProfile({ ...PLA, extra: "x" });
      await store.putProfile({ ...PLA, holeComp: 0.2, calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } });
      await store.putProfile(PETG);
      expect(await store.listProfiles()).toEqual([PETG, { ...PLA, holeComp: 0.2, calibratedAt: { printed: "2026-12-01T00:00:00.000Z" } }].sort((a, b) => (a.id < b.id ? -1 : 1)));
      await expect(store.putProfile({ id: "x" })).rejects.toThrow(/profile/);
      expect(await store.deleteProfile(PLA.id)).toBe(true);
      expect(await store.deleteProfile(PLA.id)).toBe(false);
      expect(await store.listProfiles()).toEqual([PETG]);
    });

    it("stores the user's own printers by name", async () => {
      expect(await store.listPrinters()).toEqual([]);
      const ender = await store.putPrinter({ name: " Ender 5 ", volume: [220, 220, 300], speed: "slow", extra: 1 });
      expect(ender).toMatchObject({ name: "Ender 5", volume: [220, 220, 300], speed: "slow" });
      expect(ender).not.toHaveProperty("extra");
      await store.putPrinter({ name: "Anet A8", volume: [220, 220, 240], speed: "slow" });
      await store.putPrinter({ name: "Ender 5", volume: [220, 220, 280], speed: "normal" });
      expect((await store.listPrinters()).map((p) => [p.name, p.volume[2], p.speed])).toEqual([
        ["Anet A8", 240, "slow"],
        ["Ender 5", 280, "normal"],
      ]);
      await expect(store.putPrinter({ name: "X", volume: [1, 2, 3] })).rejects.toThrow(/printer/);
      expect(await store.deletePrinter("Anet A8")).toBe(true);
      expect(await store.deletePrinter("Anet A8")).toBe(false);
      expect((await store.listPrinters()).map((p) => p.name)).toEqual(["Ender 5"]);
    });

    it("keeps what the printer costs", async () => {
      await store.putPrinter({ name: "Ender 5", volume: [220, 220, 300], speed: "slow", price: 300, lifeHours: 4000, upkeepPerHour: 0.05 });
      expect((await store.listPrinters())[0]).toMatchObject({ price: 300, lifeHours: 4000, upkeepPerHour: 0.05 });
    });

    it("keeps the printer's power", async () => {
      expect(await store.putPrinter({ name: "Ender 5", volume: [220, 220, 300], speed: "slow", watts: 180.4 })).toMatchObject({ watts: 180 });
      expect((await store.listPrinters())[0]!.watts).toBe(180);
      await expect(store.putPrinter({ name: "X", volume: [220, 220, 220], watts: 99999 })).rejects.toThrow(/power/);
    });

    it("stores the user's own materials by name, whatever the spelling", async () => {
      expect(await store.listMaterials()).toEqual([]);
      const cf = await store.putMaterial({ name: " PETG-CF ", base: "PETG", density: 1.3, extra: 1 });
      expect(cf).toMatchObject({ name: "PETG-CF", base: "PETG", density: 1.3 });
      expect(cf).not.toHaveProperty("extra");
      await store.putMaterial({ name: "Holz-PLA", base: "PLA" });
      await store.putMaterial({ name: "petg-cf", base: "PETG", pricePerKg: 35 });
      expect((await store.listMaterials()).map((m) => [m.name, m.base, m.density, m.pricePerKg])).toEqual([
        ["Holz-PLA", "PLA", undefined, undefined],
        ["petg-cf", "PETG", undefined, 35],
      ]);
      await expect(store.putMaterial({ name: "X", base: "Nylon" })).rejects.toThrow(/material/);
      expect(await store.deleteMaterial("PETG-CF")).toBe(true);
      expect(await store.deleteMaterial("PETG-CF")).toBe(false);
      expect((await store.listMaterials()).map((m) => m.name)).toEqual(["Holz-PLA"]);
    });

    it("stores the user's own OpenSCAD libraries and knows which parts use them", async () => {
      expect(await store.listScadLibs()).toEqual([]);
      const saved = await store.putScadLib({ name: "threads.scad", files: { "threads.scad": "module t() {}" } });
      expect(saved).toMatchObject({ name: "threads.scad", ai: false, paths: ["threads.scad"], size: 13 });
      expect(saved).not.toHaveProperty("files");
      await store.putScadLib({ name: "Nop", ai: true, files: { "core.scad": "use <threads.scad>", "a/b.scad": "" } });
      expect((await store.listScadLibs()).map((l) => [l.name, l.ai])).toEqual([["Nop", true], ["threads.scad", false]]);
      expect(await store.getScadLib("nop")).toMatchObject({ name: "Nop", files: { "core.scad": "use <threads.scad>", "a/b.scad": "" } });
      expect(await store.getScadLib("x")).toBeUndefined();

      const direct = await store.createPart("Direkt", v("use <threads.scad>\ncube(1);"));
      await store.addVersion(direct.id, v("cube(1);"));
      const through = await store.createPart("Über Nop", v("include <Nop/core.scad>\ncube(1);"));
      await store.createPart("Ohne", v("// use <threads.scad>\ncube(1);"));
      expect(await store.partsUsingScadLib("threads.scad")).toEqual([{ id: direct.id, name: "Direkt" }, { id: through.id, name: "Über Nop" }]);
      expect(await store.partsUsingScadLib("Nop")).toEqual([{ id: through.id, name: "Über Nop" }]);

      expect(await store.setScadLibAi("Threads.scad", true)).toBe(true);
      expect(await store.getScadLib("threads.scad")).toMatchObject({ ai: true, files: { "threads.scad": "module t() {}" } });
      expect(await store.setScadLibAi("x", true)).toBe(false);
      await store.putScadLib({ name: "NOP", files: { "c.scad": "" } });
      expect((await store.listScadLibs()).map((l) => l.name)).toEqual(["NOP", "threads.scad"]);
      await expect(store.putScadLib({ name: "BOSL2", files: { "a.scad": "" } })).rejects.toThrow(/library/);
      expect(await store.deleteScadLib("nop")).toBe(true);
      expect(await store.deleteScadLib("nop")).toBe(false);
    });

    it("keeps the own material of profiles and parts", async () => {
      const profile = { ...PETG, id: "a::petg-cf", ownMaterial: "PETG-CF" };
      expect(await store.putProfile(profile)).toEqual(profile);
      expect(await store.listProfiles()).toEqual([profile]);
      const { id } = await store.createPart("Clip", { ...v(), profile });
      expect((await store.listParts())[0]!.latest).toMatchObject({ material: "PETG", ownMaterial: "PETG-CF" });
      expect((await store.getPart(id))!.history[0]!.profileName).toContain("PETG-CF");
      expect((await store.getVersion(id, 1))!.profile.ownMaterial).toBe("PETG-CF");
      await store.addVersion(id, v());
      expect((await store.listParts())[0]!.latest).not.toHaveProperty("ownMaterial");
    });

    it("stores cost settings", async () => {
      expect(await store.getCosts()).toEqual({ currency: "€", perKg: {} });
      const saved = await store.putCosts({ currency: "CHF", perKg: { PLA: 18, PETG: 21 }, perKwh: 0.3, printerPrice: 900, extra: 1 });
      expect(saved).toMatchObject({ currency: "CHF", perKg: { PLA: 18, PETG: 21 }, perKwh: 0.3, printerPrice: 900 });
      expect(saved).not.toHaveProperty("extra");
      expect(typeof saved.updatedAt).toBe("string");
      expect(await store.getCosts()).toEqual(saved);
      await expect(store.putCosts({ perKg: { PLA: -1 } })).rejects.toThrow(/costs/);
      expect(await store.putCosts({ currency: "€", perKg: {} })).toMatchObject({ currency: "€", perKg: {} });
      expect((await store.getCosts()).perKwh).toBeUndefined();
    });

    describe("profiles changed in two places", () => {
      const stored = async (id: string) => (await store.listProfiles()).find((p) => p.id === id);

      it("refuses a change to a profile that is stored differently meanwhile", async () => {
        const seen = await store.putProfile(PLA);
        await store.putProfile({ ...seen, holeComp: 0.2 }, seen);
        await expect(store.putProfile({ ...seen, holeComp: 0.3 }, seen)).rejects.toThrow(ConflictError);
        expect((await stored(PLA.id))!.holeComp).toBe(0.2);
      });

      it("takes a change to a profile as it was listed", async () => {
        await store.putProfile({ ...PLA, holes: { through: { M3: 0.2 } }, calibratedAt: { printed: "2026-12-01T10:00:00.000Z" } });
        const seen = (await stored(PLA.id))!;
        await store.putProfile({ ...seen, holeComp: 0.25 }, seen);
        expect((await stored(PLA.id))!.holeComp).toBe(0.25);
      });

      it("refuses a new profile when there is one already, and a change to a deleted one", async () => {
        const seen = await store.putProfile(PLA, null);
        await expect(store.putProfile(PLA, null)).rejects.toThrow(ConflictError);
        await store.deleteProfile(PLA.id);
        await expect(store.putProfile(PLA, seen)).rejects.toThrow(ConflictError);
        expect(await store.listProfiles()).toEqual([]);
      });

      it("stores nothing but the profile", async () => {
        await store.putProfile(PLA, null);
        expect(await stored(PLA.id)).not.toHaveProperty("expected");
      });
    });

    it("lists the profiles with ratings a profile learns from, each once, saved or not", async () => {
      expect(await store.ratedProfiles()).toEqual([]);
      const a = await store.createPart("A", v());
      await store.addFeedback(a.id, 1, { rating: "tight", mate: "printed", fit: "slide" });
      await store.addFeedback(a.id, 1, { rating: "fits", mate: "printed", fit: "slide" });
      const b = await store.createPart("B", v("cube(1);", { profile: PETG }));
      await store.addFeedback(b.id, 1, { rating: "fits" }); // names no fit
      expect(await store.ratedProfiles()).toEqual([PLA.id]);
      await store.addProbeRating(PETG.id, { kind: "gap", size: [], fit: "slide", mate: "printed", clearance: 0.4, rating: "fits" });
      await store.addProbeRating(PLA.id, { kind: "gap", size: [], fit: "slide", mate: "printed", clearance: 0.4, rating: "fits" });
      expect(await store.ratedProfiles()).toEqual([PETG.id, PLA.id].sort());
    });

    describe("backup", () => {
      async function fill(s: LibraryStore) {
        await s.putProfile({ ...PLA, printed: { ...PLA.printed, slide: 0.25 }, calibratedAt: { printed: "2026-12-01T10:00:00.000Z" } });
        const p = await s.createPart("Rohrschelle", { ...v(), values: { d: 20 }, chat: { entries: [{ role: "user", text: "hi" }] }, thumbnail: TINY_PNG, note: "erste" });
        await s.addVersion(p.id, { code: "cube(12);", values: { d: 21 }, profile: PLA });
        await s.addFeedback(p.id, 2, { rating: "tight", mate: "external", fit: "slide", severity: 2, note: "klemmt" });
        await s.createPart("Haken", v());
        await s.setTags(p.id, ["Garten", "Rohr"]);
        await s.putPrinter({ name: "Ender 5", volume: [220, 220, 300], speed: "slow" });
        await s.putMaterial({ name: "PETG-CF", base: "PETG", pricePerKg: 35 });
        await s.putScadLib({ name: "Nop", ai: true, files: { "core.scad": "x = 1;" } });
        await s.putCosts({ currency: "€", perKg: { PLA: 20 }, perKwh: 0.35 });
        await s.addProbeRating(PLA.id, { ...RING, rating: "tight" });
        return p.id;
      }

      it("restores everything into an empty library", async () => {
        const id = await fill(store);
        const file = JSON.parse(JSON.stringify(await store.exportBackup()));
        expect(file).toMatchObject({ format: "partailor-backup", version: 1 });
        expect(file.parts.map((p: { name: string }) => p.name)).toEqual(["Rohrschelle", "Haken"]);

        const other = await make();
        expect(await other.restoreBackup(file)).toEqual({ profilesAdded: 1, profilesKept: 0, partsAdded: 2, partsKept: 0, printersAdded: 1, printersKept: 0, materialsAdded: 1, materialsKept: 0, scadLibsAdded: 1, scadLibsKept: 0, probeRatingsAdded: 1, probeRatingsKept: 0, costsAdded: true });
        expect(await other.getCosts()).toEqual(await store.getCosts());
        expect(await other.listProfiles()).toEqual(await store.listProfiles());
        expect(await other.listPrinters()).toEqual(await store.listPrinters());
        expect(await other.listMaterials()).toEqual(await store.listMaterials());
        expect(await other.listParts()).toEqual(await store.listParts());
        expect(await other.getPart(id)).toEqual(await store.getPart(id));
        expect(await other.getVersion(id, 1)).toEqual(await store.getVersion(id, 1));
        expect(await other.getVersion(id, 2)).toEqual(await store.getVersion(id, 2));
        expect(await other.thumbnail(id, 1)).toBe(TINY_PNG);
        expect((await other.getPart(id))!.tags).toEqual(["Garten", "Rohr"]);
        expect(await other.profileFeedback(PLA.id)).toEqual(await store.profileFeedback(PLA.id));
        expect(await other.probeRatings(PLA.id)).toEqual(await store.probeRatings(PLA.id));
        expect(await other.probeRatings(PLA.id)).toHaveLength(1);
        // Versions continue after the restored ones.
        expect(await other.addVersion(id, v())).toBe(3);
        expect(JSON.parse(JSON.stringify(await other.exportBackup())).parts).toHaveLength(2);
      });

      it("keeps the ratings in the order they were given", async () => {
        const { id } = await store.createPart("Clip", v());
        await store.addVersion(id, v());
        await store.addFeedback(id, 2, { rating: "fits", mate: "external", fit: "slide" });
        await new Promise((r) => setTimeout(r, 5));
        await store.addFeedback(id, 1, { rating: "loose", mate: "external", fit: "slide" });
        const other = await make();
        await other.restoreBackup(await store.exportBackup());
        expect((await other.getPart(id))!.lastRating).toBe("loose");
        expect((await other.listParts())[0]!.lastRating).toBe("loose");
      });

      it("reads files from before test pieces could be rated, and refuses broken ratings", async () => {
        await fill(store);
        const { probeRatings, ...older } = JSON.parse(JSON.stringify(await store.exportBackup()));
        const other = await make();
        expect(await other.restoreBackup(older)).toMatchObject({ partsAdded: 2, probeRatingsAdded: 0 });
        const third = await make();
        await expect(third.restoreBackup({ ...older, probeRatings: [{ ...probeRatings[0], size: ["x"] }] })).rejects.toThrow(/test piece 1/);
        expect(await third.listParts()).toEqual([]);
      });

      it("never overwrites: existing parts and profiles stay as they are", async () => {
        const id = await fill(store);
        const file = await store.exportBackup();
        await store.renamePart(id, "Umbenannt");
        await store.putProfile({ ...PLA, printed: { ...PLA.printed, slide: 0.3 } });
        await store.putPrinter({ name: "Ender 5", volume: [235, 235, 300], speed: "slow" });
        await store.putMaterial({ name: "Petg-CF", base: "PETG", pricePerKg: 40 });
        await store.putScadLib({ name: "Nop", files: { "core.scad": "x = 2;" } });
        await store.putCosts({ currency: "€", perKg: { PLA: 25 } });
        expect(await store.restoreBackup(file)).toEqual({ profilesAdded: 0, profilesKept: 1, partsAdded: 0, partsKept: 2, printersAdded: 0, printersKept: 1, materialsAdded: 0, materialsKept: 1, scadLibsAdded: 0, scadLibsKept: 1, probeRatingsAdded: 0, probeRatingsKept: 1, costsAdded: false });
        expect((await store.getCosts()).perKg.PLA).toBe(25);
        expect((await store.listPrinters())[0]!.volume[0]).toBe(235);
        expect((await store.listMaterials()).map((m) => [m.name, m.pricePerKg])).toEqual([["Petg-CF", 40]]);
        expect((await store.getPart(id))!.name).toBe("Umbenannt");
        expect((await store.listProfiles())[0]!.printed.slide).toBe(0.3);
      });

      it("rejects files that are not backups, and bad parts, without changing anything", async () => {
        const other = await make();
        await expect(other.restoreBackup({ hello: 1 })).rejects.toThrow(/not a Partailor backup/);
        await expect(other.restoreBackup({ format: "partailor-backup", version: 99, profiles: [], parts: [] })).rejects.toThrow(/newer/);
        // Files written before the rename still restore.
        expect(await other.restoreBackup({ format: "print2fit-backup", version: 1, profiles: [], parts: [] })).toMatchObject({ partsAdded: 0 });
        await fill(store);
        const file = await store.exportBackup();
        file.parts.push({ ...file.parts[0]!, id: "other", versions: [{ ...file.parts[0]!.versions[0]!, code: "" }] });
        await expect(other.restoreBackup(file)).rejects.toThrow(/version 1: code required/);
        await expect(other.restoreBackup({ ...file, parts: [{ ...file.parts[0]!, tags: "Garten" }] })).rejects.toThrow(/tags/);
        await expect(other.restoreBackup({ ...file, printers: [{ name: "X", volume: [1, 1, 1] }] })).rejects.toThrow(/backup printer 1/);
        await expect(other.restoreBackup({ ...file, materials: [{ name: "X" }] })).rejects.toThrow(/backup material 1/);
        await expect(other.restoreBackup({ ...file, costs: { perKg: { PLA: "x" } } })).rejects.toThrow(/backup costs/);
        expect((await other.getCosts()).updatedAt).toBeUndefined();
        expect(await other.listPrinters()).toEqual([]);
        expect(await other.listMaterials()).toEqual([]);
        expect(await other.listParts()).toEqual([]);
        expect(await other.listProfiles()).toEqual([]);
      });
    });
  });
}
