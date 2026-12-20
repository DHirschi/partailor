import { describe, expect, it } from "vitest";
import { readJson, readText, writeJson, writeText } from "./storage";

function memory(limit = Infinity): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (v.length > limit) throw new DOMException("full", "QuotaExceededError");
      m.set(k, v);
    },
    removeItem: (k: string) => void m.delete(k),
  } as Storage;
}

describe("storage", () => {
  it("reads and writes text and JSON", () => {
    const s = memory();
    expect(readText("a", s)).toBeNull();
    expect(writeText("a", "x", s)).toBe(true);
    expect(readText("a", s)).toBe("x");
    expect(writeText("a", null, s)).toBe(true);
    expect(readText("a", s)).toBeNull();
    expect(writeJson("j", { n: 1 }, s)).toBe(true);
    expect(readJson("j", {}, s)).toEqual({ n: 1 });
    expect(readJson("missing", [1], s)).toEqual([1]);
    s.setItem("bad", "{nope");
    expect(readJson("bad", "fallback", s)).toBe("fallback");
  });

  it("never throws: a full quota or blocked storage only reports failure", () => {
    expect(writeText("a", "too long", memory(3))).toBe(false);
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); }, removeItem: () => { throw new Error("blocked"); } } as unknown as Storage;
    expect(readText("a", blocked)).toBeNull();
    expect(readJson("a", 7, blocked)).toBe(7);
    expect(writeJson("a", 1, blocked)).toBe(false);
    expect(writeText("a", null, blocked)).toBe(false);
    expect(writeText("a", "x", undefined)).toBe(false);
  });
});
