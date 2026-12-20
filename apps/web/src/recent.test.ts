import { describe, expect, it } from "vitest";
import { noteRecent, readRecent } from "./recent";

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
}

describe("recent templates", () => {
  it("puts the latest first, without repeats, at most four", () => {
    const store = memory();
    for (const id of ["a", "b", "c", "a", "d", "e"]) noteRecent(id, store);
    expect(readRecent(store)).toEqual(["e", "d", "a", "c"]);
  });

  it("ignores broken entries", () => {
    const store = memory();
    store.setItem("partailor.recentTemplates", '{"x":1}');
    expect(readRecent(store)).toEqual([]);
  });
});
