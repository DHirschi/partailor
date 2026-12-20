import "fake-indexeddb/auto";
import { defaultProfile } from "@partailor/core";
import { TINY_PNG } from "@partailor/core/library-contract";
import { describe, expect, it } from "vitest";
import { copyName, duplicatePart, loadSort, renameTag, retag, saveSort, sortParts } from "./actions";
import { BrowserLibrary } from "./browser";

const PLA = defaultProfile("PLA");
let dbs = 0;
const lib = () => BrowserLibrary.open(`actions-${++dbs}`);

describe("sorting", () => {
  const parts = [
    { name: "beta", createdAt: "2026-01-02" },
    { name: "Teil 10", createdAt: "2026-01-03" },
    { name: "Alpha", createdAt: "2026-01-01" },
    { name: "Teil 9", createdAt: "2026-01-04" },
  ];
  it("keeps the store order, or sorts by creation or by name", () => {
    expect(sortParts(parts, "changed")).toBe(parts);
    expect(sortParts(parts, "created").map((p) => p.name)).toEqual(["Teil 9", "Teil 10", "beta", "Alpha"]);
    expect(sortParts(parts, "name", "de").map((p) => p.name)).toEqual(["Alpha", "beta", "Teil 9", "Teil 10"]);
    expect(parts[0]!.name).toBe("beta");
  });
  it("remembers the choice", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as Storage;
    expect(loadSort(store)).toBe("changed");
    saveSort("name", store);
    expect(loadSort(store)).toBe("name");
    m.set("partailor.librarySort", "junk");
    expect(loadSort(store)).toBe("changed");
    saveSort("changed", store);
    expect(m.size).toBe(0);
  });
});

describe("retag", () => {
  it("renames in place, removes, merges and reports no change", () => {
    expect(retag(["Garten", "Rohr"], "garten", "Außen")).toEqual(["Außen", "Rohr"]);
    expect(retag(["Garten", "Rohr"], "Garten", "  ")).toEqual(["Rohr"]);
    expect(retag(["Garten", "Außen"], "Garten", "außen")).toEqual(["außen"]);
    expect(retag(["Garten"], "Küche", "x")).toBeUndefined();
    expect(retag(["Garten"], "Garten", "Garten")).toBeUndefined();
    expect(retag(["Garten"], "Garten", "garten")).toEqual(["garten"]);
  });

  it("renames and removes a tag on every part", async () => {
    const l = await lib();
    const a = await l.createPart("A", { code: "cube(1);", values: {}, profile: PLA });
    const b = await l.createPart("B", { code: "cube(1);", values: {}, profile: PLA });
    const c = await l.createPart("C", { code: "cube(1);", values: {}, profile: PLA });
    await l.setTags(a.id, ["Garten", "Rohr"]);
    await l.setTags(b.id, ["garten"]);
    await l.setTags(c.id, ["Küche"]);
    expect(await renameTag(l, "Garten", "Außen")).toBe(2);
    expect((await l.getPart(a.id))!.tags).toEqual(["Außen", "Rohr"]);
    expect((await l.getPart(b.id))!.tags).toEqual(["Außen"]);
    expect(await renameTag(l, "außen", "")).toBe(2);
    expect((await l.getPart(a.id))!.tags).toEqual(["Rohr"]);
    expect((await l.getPart(c.id))!.tags).toEqual(["Küche"]);
    l.close();
  });
});

describe("duplicatePart", () => {
  it("copies one version with preview and tags, but no history or feedback", async () => {
    const l = await lib();
    const { id } = await l.createPart("Halter", { code: "cube(1);", values: { w: 1 }, profile: PLA, thumbnail: TINY_PNG, note: "erste" });
    await l.addVersion(id, { code: "cube(2);", values: { w: 2 }, profile: PLA, chat: { entries: [1] } });
    await l.addFeedback(id, 2, { rating: "fits" });
    await l.setTags(id, ["Garten"]);

    const copy = (await duplicatePart(l, id, 2, copyName("Halter", "Kopie")))!;
    expect(copy.n).toBe(1);
    const p = (await l.getPart(copy.id))!;
    expect(p).toMatchObject({ name: "Halter (Kopie)", tags: ["Garten"], versions: 1, lastRating: null });
    expect(await l.getVersion(copy.id, 1)).toMatchObject({ code: "cube(2);", values: { w: 2 }, chat: { entries: [1] }, hasThumbnail: false });

    const first = (await duplicatePart(l, id, 1, "Erste"))!;
    expect(await l.getVersion(first.id, 1)).toMatchObject({ code: "cube(1);", note: "erste", hasThumbnail: true });
    expect(await l.thumbnail(first.id, 1)).toBe(TINY_PNG);
    expect(await duplicatePart(l, "nope", 1, "x")).toBeUndefined();
    l.close();
  });

  it("keeps copy names within 120 characters", () => {
    expect(copyName("Halter", "Kopie")).toBe("Halter (Kopie)");
    const long = copyName("x".repeat(120), "Kopie");
    expect(long).toHaveLength(120);
    expect(long.endsWith(" (Kopie)")).toBe(true);
  });
});
