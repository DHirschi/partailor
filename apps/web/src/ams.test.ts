import { describe, expect, it } from "vitest";
import { amsSwitch } from "./ams";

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
});
