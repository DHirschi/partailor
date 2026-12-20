import { parseCustomizer } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { fileName, fingerprintValues, keepCompatible, partFingerprint } from "./values";

describe("part values", () => {
  it("keeps only values that still fit the parameters", () => {
    const params = parseCustomizer('w = 10; // [1:50]\nlabel = "a";\nflip = false;\nsize = [1, 2];\nshape = "round"; // [round, square]\n');
    const kept = keepCompatible(params, { w: 20, label: 5, flip: true, size: [1, 2, 3], shape: "square", gone: 1 });
    expect(kept).toEqual({ w: 20, flip: true, shape: "square" });
    expect(keepCompatible(params, { shape: "hex", size: [3, 4] })).toEqual({ size: [3, 4] });
  });

  it("fingerprints ignore the order of values", () => {
    expect(fingerprintValues({ a: 1, b: 2 })).toBe(fingerprintValues({ b: 2, a: 1 }));
    expect(partFingerprint("c", { a: 1 }, "PLA")).not.toBe(partFingerprint("c", { a: 1 }, "PETG"));
  });

  it("makes ASCII file names", () => {
    expect(fileName(" Rohrschelle für Gärtenschlauch ")).toBe("Rohrschelle-fuer-Gaertenschlauch");
    expect(fileName("Café 2/3")).toBe("Cafe-2-3");
    expect(fileName("!!!")).toBe("partailor-part");
    expect(fileName("x".repeat(80))).toHaveLength(60);
  });
});
