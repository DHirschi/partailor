import { describe, expect, it } from "vitest";
import { materialOfFilament } from "../src/filament.js";

describe("materialOfFilament", () => {
  it("maps the types printers report to profile materials", () => {
    expect(materialOfFilament("PLA")).toBe("PLA");
    expect(materialOfFilament("PLA-S")).toBe("PLA");
    expect(materialOfFilament("pla basic")).toBe("PLA");
    expect(materialOfFilament("PETG")).toBe("PETG");
    expect(materialOfFilament("PET-CF")).toBe("PETG");
    expect(materialOfFilament("ASA")).toBe("ABS/ASA");
    expect(materialOfFilament("ABS-GF")).toBe("ABS/ASA");
    expect(materialOfFilament("TPU-AMS")).toBe("TPU");
  });

  it("has no material for other types or nothing", () => {
    for (const t of ["PC", "PA6-CF", "PVA", "", undefined]) expect(materialOfFilament(t)).toBeUndefined();
  });
});
