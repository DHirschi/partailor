import { describe, expect, it } from "vitest";
import { allTags, filterByTags, loadSelected, saveSelected, tagChips } from "./tags";

const parts = [
  { id: "a", tags: ["Garten", "Rohr"] },
  { id: "b", tags: ["garten"] },
  { id: "c", tags: ["Küche", "Rohr"] },
  { id: "d", tags: [] },
];

describe("tag filter", () => {
  it("keeps parts with every selected tag, ignoring case", () => {
    expect(filterByTags(parts, []).map((p) => p.id)).toEqual(["a", "b", "c", "d"]);
    expect(filterByTags(parts, ["GARTEN"]).map((p) => p.id)).toEqual(["a", "b"]);
    expect(filterByTags(parts, ["garten", "rohr"]).map((p) => p.id)).toEqual(["a"]);
  });

  it("shows selected chips first, then the tags of what is left by count", () => {
    expect(tagChips(parts, [])).toEqual([
      { tag: "Garten", count: 2, on: false },
      { tag: "Rohr", count: 2, on: false },
      { tag: "Küche", count: 1, on: false },
    ]);
    expect(tagChips(parts, ["garten"])).toEqual([
      { tag: "Garten", count: 2, on: true },
      { tag: "Rohr", count: 1, on: false },
    ]);
    // A selected tag nobody has any more stays switchable.
    expect(tagChips(parts, ["Weg"])).toEqual([{ tag: "Weg", count: 0, on: true }]);
  });

  it("lists every tag once for suggestions", () => {
    expect(allTags(parts)).toEqual(["Garten", "Küche", "Rohr"]);
  });
});

describe("remembered selection", () => {
  it("stores and reads the selection, and survives junk", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as Storage;
    expect(loadSelected(store)).toEqual([]);
    saveSelected(["Garten"], store);
    expect(loadSelected(store)).toEqual(["Garten"]);
    saveSelected([], store);
    expect(m.size).toBe(0);
    m.set("partailor.libraryTags", "{nope");
    expect(loadSelected(store)).toEqual([]);
  });
});
