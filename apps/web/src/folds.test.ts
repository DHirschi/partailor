import { describe, expect, it } from "vitest";
import { foldKey, readFolded, writeFolded } from "./folds";

function memory(): Storage {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
}

describe("folded groups", () => {
  it("recognises a part by its parameter names, in any order", () => {
    expect(foldKey(["b", "a"])).toBe(foldKey(["a", "b"]));
    expect(foldKey(["a"])).not.toBe(foldKey(["a", "b"]));
  });

  it("remembers the folded groups per part", () => {
    const store = memory();
    writeFolded("box", new Set(["Lid"]), store);
    writeFolded("clamp", new Set(["Rod", "Screw"]), store);
    expect([...readFolded("box", store)]).toEqual(["Lid"]);
    expect([...readFolded("clamp", store)].sort()).toEqual(["Rod", "Screw"]);
    expect(readFolded("other", store).size).toBe(0);
  });

  it("drops a part once nothing is folded, and forgets the oldest beyond the limit", () => {
    const store = memory();
    writeFolded("box", new Set(["Lid"]), store);
    writeFolded("box", new Set(), store);
    expect(store.getItem("partailor.folded")).toBe("{}");
    for (let i = 0; i < 205; i++) writeFolded(`p${i}`, new Set(["G"]), store);
    expect(readFolded("p0", store).size).toBe(0);
    expect(readFolded("p204", store).size).toBe(1);
  });
});
