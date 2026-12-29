import { describe, expect, it } from "vitest";
import { arrange, blockedCorner, estimatePrintTime, InputError, isUndescribed, listedSizes, normalizePrinter, oversize, plateOrigin, PRINTERS, PRINTER_SPECS, printerSpec, SPEED_FACTOR } from "../src/index.js";

describe("printers", () => {
  it("knows the build volume of every printer in the picker", () => {
    expect(PRINTER_SPECS.map((p) => p.name)).toEqual(PRINTERS);
    for (const p of PRINTER_SPECS) {
      expect(p.volume).toHaveLength(3);
      for (const v of p.volume) expect(v).toBeGreaterThanOrEqual(100);
    }
    expect(printerSpec("Bambu Lab P2S").volume).toEqual([256, 256, 256]);
    expect(printerSpec("Bambu Lab A1 mini").volume).toEqual([180, 180, 180]);
    expect(printerSpec("Prusa MK4S")).toMatchObject({ volume: [250, 210, 220], speed: "normal" });
  });

  it("knows the printers that cut the filament in the front-left corner", () => {
    for (const n of ["P1S", "P1P", "X1 Carbon", "X1E"]) expect(blockedCorner(`Bambu Lab ${n}`)).toEqual([18, 28]);
    for (const n of ["Bambu Lab P2S", "Bambu Lab A1", "Prusa MK4S", "Mein Drucker"]) expect(blockedCorner(n)).toBeUndefined();
  });

  it("prefers the user's own sizes and falls back to the default", () => {
    const own = [{ name: "Voron 2.4", volume: [350, 350, 330] as [number, number, number], speed: "fast" as const }];
    expect(printerSpec("Voron 2.4", own).volume).toEqual([350, 350, 330]);
    expect(printerSpec("Mein Drucker")).toEqual({ name: "Mein Drucker", volume: [256, 256, 256], speed: "fast" });
    expect(isUndescribed("Mein Drucker", own)).toBe(true);
    expect(isUndescribed("Voron 2.4", [])).toBe(false);
  });

  it("checks printer entries", () => {
    expect(normalizePrinter({ name: "  Ender  5 ", volume: [220, 220.04, 300], speed: "slow" })).toMatchObject({ name: "Ender 5", volume: [220, 220, 300], speed: "slow" });
    expect(normalizePrinter({ name: "X", volume: [200, 200, 200], speed: "warp" }).speed).toBe("fast");
    expect(() => normalizePrinter({ name: "", volume: [200, 200, 200] })).toThrow(InputError);
    expect(() => normalizePrinter({ name: "X", volume: [200, 200] })).toThrow(InputError);
    expect(() => normalizePrinter({ name: "X", volume: [20, 200, 200] })).toThrow(InputError);
    expect(() => normalizePrinter({ name: "X", volume: [200, 200, "a"] })).toThrow(InputError);
  });

  it("keeps what a printer costs and checks it", () => {
    const own = normalizePrinter({ name: "Bambu Lab P2S", volume: [256, 256, 256], price: 549.999, lifeHours: 6000.4, upkeepPerHour: 0.125 });
    expect(own).toMatchObject({ price: 550, lifeHours: 6000, upkeepPerHour: 0.125 });
    expect(printerSpec("Bambu Lab P2S", [own])).toMatchObject({ price: 550, lifeHours: 6000, upkeepPerHour: 0.125 });
    expect(normalizePrinter({ name: "X", volume: [200, 200, 200], price: null, lifeHours: undefined })).not.toHaveProperty("price");
    for (const bad of [{ price: -1 }, { price: "5" }, { lifeHours: 0 }, { upkeepPerHour: 101 }]) expect(() => normalizePrinter({ name: "X", volume: [200, 200, 200], ...bad })).toThrow(InputError);
  });

  it("goes back to the listed sizes without losing power and price", () => {
    const own = { name: "Voron 2.4", volume: [250, 250, 250] as [number, number, number], speed: "slow" as const };
    expect(listedSizes(own)).toBeUndefined();
    expect(listedSizes({ ...own, watts: 300, price: 900 })).toEqual({ ...printerSpec("Voron 2.4"), watts: 300, price: 900 });
  });

  it("names what does not fit", () => {
    expect(oversize([100, 100, 100], [180, 180, 180])).toEqual([]);
    expect(oversize([200, 100, 190], [180, 180, 180])).toEqual(["footprint", "height"]);
    expect(oversize([240, 200, 50], [250, 210, 220])).toEqual([]);
    expect(oversize([200, 240, 50], [250, 210, 220])).toEqual(["footprint"]);
  });

  it("lays out on rectangular plates", () => {
    // Prusa MK4S: 250 × 210 mm. Two 110 × 90 pieces go side by side, the next row starts above them.
    const placed = arrange([[110, 90], [110, 90], [110, 90], [110, 90], [110, 90]], [250, 210]);
    expect(placed.map((p) => p.plate)).toEqual([0, 0, 0, 0, 1]);
    expect(placed[2]).toMatchObject({ x: 12, y: 108 });
    expect(plateOrigin(1, 2, [250, 210])).toEqual([300, 0]);
    expect(plateOrigin(2, 3, [250, 210])).toEqual([0, -252]);
  });

  it("takes longer on slower printers, except for heating", () => {
    const est = { volume: 20000, printed: 10000, solid: 6000, grams: 12, meters: 4 };
    const settings = { layer: 0.2, walls: 2, infill: 15 } as Parameters<typeof estimatePrintTime>[1];
    const fast = estimatePrintTime(est, settings, 20);
    const slow = estimatePrintTime(est, settings, 20, SPEED_FACTOR.slow);
    expect(slow - 240).toBeCloseTo((fast - 240) * SPEED_FACTOR.slow);
  });
});
