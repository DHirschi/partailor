import { describe, expect, it } from "vitest";
import { amsLastSeen, amsSwitch, setAmsLastSeen } from "./ams";

describe("following the AMS", () => {
  it("takes the AMS material on the first look", () => {
    expect(amsSwitch("PETG", null, "PLA", true)).toBe("PETG");
    expect(amsSwitch("PLA", null, "PLA", true)).toBeUndefined();
  });

  it("keeps a material picked by hand until the AMS changes", () => {
    // AMS still PETG, user picked PLA by hand: stays PLA
    expect(amsSwitch("PETG", "PETG", "PLA", true)).toBeUndefined();
    // AMS changes to TPU: follows
    expect(amsSwitch("TPU", "PETG", "PLA", true)).toBe("TPU");
  });

  it("does nothing when switched off or for filaments without a profile", () => {
    expect(amsSwitch("PETG", null, "PLA", false)).toBeUndefined();
    expect(amsSwitch(undefined, null, "PLA", true)).toBeUndefined();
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
