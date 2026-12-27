import { describe, expect, it } from "vitest";
import { amsLastSeen, amsSwitch, choiceKey, filamentToRemember, setAmsLastSeen } from "./ams";

describe("following the AMS", () => {
  it("takes the AMS material on the first look", () => {
    expect(amsSwitch("PETG", null, "PLA", true)).toBe(true);
    expect(amsSwitch("PLA", null, "PLA", true)).toBe(false);
  });

  it("keeps a material picked by hand until the AMS changes", () => {
    // AMS still PETG, user picked PLA by hand: stays PLA
    expect(amsSwitch("PETG", "PETG", "PLA", true)).toBe(false);
    // AMS changes to TPU: follows
    expect(amsSwitch("TPU", "PETG", "PLA", true)).toBe(true);
  });

  it("does nothing when switched off or for filaments without a profile", () => {
    expect(amsSwitch("PETG", null, "PLA", false)).toBe(false);
    expect(amsSwitch(undefined, null, "PLA", true)).toBe(false);
  });

  it("remembers across reloads what the AMS showed", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as unknown as Storage;
    expect(amsLastSeen(store)).toBeNull();
    setAmsLastSeen("PETG", store);
    expect(amsLastSeen(store)).toBe("PETG");
    setAmsLastSeen(undefined, store); // a filament without a profile
    expect(amsLastSeen(store)).toBeUndefined();
    setAmsLastSeen(null, store); // following switched on again
    expect(amsLastSeen(store)).toBeNull();
  });

  it("looks anew when another printer is chosen, not after a reload with the same one", () => {
    const data = new Map<string, string>();
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as unknown as Storage;
    setAmsLastSeen("PETG", store);
    expect(amsLastSeen(store, "Bambu Lab P2S")).toBe("PETG"); // saved by an older version
    setAmsLastSeen("PETG", store, "Bambu Lab P2S");
    expect(amsLastSeen(store, "Bambu Lab P2S")).toBe("PETG");
    expect(amsLastSeen(store, "Bambu Lab X1 Carbon")).toBeNull();
  });
});

describe("own materials and the AMS", () => {
  const PETG = { material: "PETG" as const };
  const CF = { material: "PETG" as const, ownMaterial: "PETG-CF" };
  it("tells an own material from the one it behaves like", () => {
    expect(amsSwitch(choiceKey(CF), choiceKey(PETG), choiceKey(PETG), true)).toBe(true);
    expect(amsSwitch(choiceKey(CF), choiceKey(PETG), choiceKey({ ...CF, ownMaterial: "petg-cf" }), true)).toBe(false);
  });

  const active = { entity: "s", label: "Tray 1", type: "PETG", name: "Bambu PETG HF", ...PETG };
  it("offers to remember a material picked by hand", () => {
    expect(filamentToRemember(active, CF, true)).toBe("Bambu PETG HF");
    // Back from a remembered own material to the built-in one.
    expect(filamentToRemember({ ...active, ...CF, remembered: true }, PETG, true)).toBe("Bambu PETG HF");
    // Nylon has no profile: whatever the user picks for it can be right.
    expect(filamentToRemember({ entity: "s", label: "", type: "PA-CF" }, { material: "ABS/ASA", ownMaterial: "Nylon" }, true)).toBe("PA-CF");
  });
  it("does not ask when there is nothing to remember", () => {
    expect(filamentToRemember(active, PETG, true)).toBeUndefined();
    expect(filamentToRemember(active, { material: "PLA" }, true)).toBeUndefined();
    expect(filamentToRemember(active, CF, false)).toBeUndefined();
    expect(filamentToRemember(null, CF, true)).toBeUndefined();
    expect(filamentToRemember({ ...active, type: "PETG-CF", name: "Bambu PETG-CF" }, CF, true)).toBeUndefined();
  });
});
