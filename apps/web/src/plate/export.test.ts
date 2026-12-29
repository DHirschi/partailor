import { describe, expect, it } from "vitest";
import { pieceSize, plateCost, plateLayout, plateSeconds } from "./export";
import type { PlateItem } from "./store";

/** A box as a triangle soup: only its corners matter for size and footprint. */
function box(w: number, d: number, h: number): Float32Array {
  return new Float32Array([0, 0, 0, w, 0, 0, w, d, 0, 0, 0, h, w, d, h, 0, d, h]);
}
const item = (id: string, positions: Float32Array, count = 1): PlateItem => ({ id, name: id, count, positions, settings: { layer: 0.2, walls: 2, infill: 15 } as PlateItem["settings"], material: "PLA", grams: 5 });

describe("plate export", () => {
  it("measures a piece", () => {
    expect(pieceSize(box(30, 20, 10))).toEqual([30, 20, 10]);
    expect(pieceSize(new Float32Array())).toEqual([0, 0, 0]);
  });
  it("lays out on the chosen printer's plate", () => {
    const items = [item("a", box(100, 80, 10), 4)];
    expect(plateLayout(items).plates).toBe(1); // P2S, 256 × 256 mm
    expect(plateLayout(items, [180, 180, 180]).plates).toBe(4); // A1 mini: one per plate
  });
  it("keeps pieces out of the corner a printer cannot use, in the preview and in the 3MF", () => {
    const many = [item("a", box(20, 10, 5), 200)];
    for (const p of plateLayout(many, [256, 256, 256], "Bambu Lab P1S").pieces) expect(p.x >= 18 || p.y >= 28).toBe(true);
    expect(plateLayout(many, [256, 256, 256], "Bambu Lab P2S").pieces.some((p) => p.x < 18 && p.y < 28)).toBe(true);
  });
});

describe("plate time and cost", () => {
  it("warms up once per plate and counts every copy", () => {
    const one = plateSeconds([item("a", box(20, 20, 10))], 1);
    const three = plateSeconds([item("a", box(20, 20, 10), 3)], 1);
    expect(three - 240).toBeCloseTo(3 * (one - 240), 6);
    expect(plateSeconds([item("a", box(20, 20, 10), 3)], 2) - three).toBeCloseTo(240, 6);
  });

  it("adds filament per material, power and wear, and leaves out filament without every spool price", () => {
    const items = [item("a", box(20, 20, 10), 2), { ...item("b", box(10, 10, 10)), material: "PETG" as const, grams: 10 }];
    const costs = { perKg: { PLA: 20, PETG: 30 }, currency: "€", perKwh: 0.4, upkeepPerHour: 0.5 };
    const c = plateCost(items, 3600, costs, { watts: 100 });
    expect(c.filament).toBeCloseTo((10 * 20 + 10 * 30) / 1000, 6);
    expect(c.power).toBeCloseTo(0.04, 6);
    expect(c.wear).toBeCloseTo(0.5, 6);
    expect(c.total).toBeCloseTo(0.5 + 0.04 + 0.5, 6);
    expect(plateCost(items, 3600, costs, { price: 5000, lifeHours: 1000, upkeepPerHour: 0 }).wear).toBeCloseTo(5, 6);
    expect(c.missing).toEqual([]);
    const without = plateCost(items, 3600, { ...costs, perKg: { PLA: 20 } }, { watts: 100 });
    expect(without.missing).toEqual(["PETG"]);
    expect(without.filament).toBeUndefined();
    expect(without.total).toBeCloseTo(0.54, 6);
  });

  it("takes an own material's price, else the one of the material it behaves like", () => {
    const cf = { ...item("a", box(20, 20, 10)), material: "PETG" as const, ownMaterial: "PETG-CF", grams: 100 };
    const costs = { perKg: { PETG: 30 }, currency: "€" };
    expect(plateCost([cf], 0, costs, { watts: 100 }, [{ name: "PETG-CF", base: "PETG", pricePerKg: 50 }]).filament).toBeCloseTo(5);
    expect(plateCost([cf], 0, costs, { watts: 100 }, [{ name: "PETG-CF", base: "PETG" }]).filament).toBeCloseTo(3);
    expect(plateCost([cf], 0, { ...costs, perKg: {} }, { watts: 100 }, []).missing).toEqual(["PETG-CF"]);
  });
});
