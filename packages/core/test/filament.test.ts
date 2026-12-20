import { describe, expect, it } from "vitest";
import { DEFAULT_PRINT } from "../src/print.js";
import { DENSITY, estimateFilament, estimatePrintTime, filamentCost, formatDuration, printCost, DEFAULT_WATTS } from "../src/filament.js";

/** A closed axis-aligned box as a triangle soup, faces pointing out. */
function box(x: number, y: number, z: number): Float32Array {
  const v = [[0, 0, 0], [x, 0, 0], [x, y, 0], [0, y, 0], [0, 0, z], [x, 0, z], [x, y, z], [0, y, z]];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const out: number[] = [];
  for (const [a, b, c, d] of quads) for (const i of [a, b, c, a, c, d]) out.push(...v[i!]!);
  return new Float32Array(out);
}

describe("filament estimate", () => {
  it("measures the volume of a closed mesh", () => {
    expect(estimateFilament(box(20, 30, 10), DEFAULT_PRINT, "PLA").volume).toBeCloseTo(6000, 3);
  });

  it("is close to what a slicer gives for a 20 mm cube (2 walls, 15 %: about 3.5 g)", () => {
    const e = estimateFilament(box(20, 20, 20), { ...DEFAULT_PRINT, walls: 2, infill: 15 }, "PLA");
    expect(e.grams).toBeGreaterThan(3);
    expect(e.grams).toBeLessThan(4.2);
    expect(e.meters).toBeCloseTo(e.printed / (Math.PI * 0.875 ** 2) / 1000, 6);
  });

  it("prints a small or thin part solid", () => {
    const e = estimateFilament(box(4, 40, 2), DEFAULT_PRINT, "PETG");
    expect(e.printed).toBeCloseTo(e.volume, 6);
    expect(e.grams).toBeCloseTo((320 / 1000) * DENSITY.PETG, 6);
  });

  it("grows with the infill and with the walls", () => {
    const cube = box(40, 40, 40);
    const at = (s: Partial<typeof DEFAULT_PRINT>) => estimateFilament(cube, { ...DEFAULT_PRINT, ...s }, "PLA").grams;
    expect(at({ infill: 40 })).toBeGreaterThan(at({ infill: 20 }));
    expect(at({ walls: 5 })).toBeGreaterThan(at({ walls: 2 }));
    expect(at({ infill: 100 })).toBeCloseTo((64000 / 1000) * DENSITY.PLA, 3);
  });

  it("costs the spool price per gram", () => {
    const e = estimateFilament(box(10, 10, 10), { ...DEFAULT_PRINT, infill: 100 }, "PLA");
    expect(filamentCost(e, 20)).toBeCloseTo((1.24 * 20) / 1000, 6);
  });
});

describe("print time", () => {
  it("grows with the plastic and the layers and starts with the warm-up", () => {
    const small = estimateFilament(box(20, 20, 10), DEFAULT_PRINT, "PLA");
    const big = estimateFilament(box(80, 80, 40), DEFAULT_PRINT, "PLA");
    const ts = estimatePrintTime(small, DEFAULT_PRINT, 10);
    const tb = estimatePrintTime(big, DEFAULT_PRINT, 40);
    expect(ts).toBeGreaterThan(240);
    expect(ts).toBeLessThan(30 * 60);
    expect(tb).toBeGreaterThan(ts * 3);
    expect(estimatePrintTime(small, { ...DEFAULT_PRINT, layer: 0.1 }, 10)).toBeGreaterThan(ts);
  });

  it("formats minutes and hours", () => {
    expect(formatDuration(20)).toBe("1 min");
    expect(formatDuration(45 * 60)).toBe("45 min");
    expect(formatDuration(60 * 60)).toBe("1 h");
    expect(formatDuration(2 * 3600 + 11 * 60, "Std.")).toBe("2 Std. 10 min");
  });
});

describe("print cost", () => {
  it("adds filament, power and wear for the rates given", () => {
    const c = printCost(50, 2 * 3600, { perKg: 20, perKwh: 0.3, watts: 150, perHour: 0.25 });
    expect(c.filament).toBeCloseTo(1, 6);
    expect(c.power).toBeCloseTo(0.15 * 2 * 0.3, 6);
    expect(c.wear).toBeCloseTo(0.5, 6);
    expect(c.total).toBeCloseTo(1 + 0.09 + 0.5, 6);
  });

  it("leaves out parts without a rate and uses the default draw", () => {
    const c = printCost(50, 3600, { perKwh: 1 });
    expect(c.filament).toBeUndefined();
    expect(c.wear).toBeUndefined();
    expect(c.power).toBeCloseTo(DEFAULT_WATTS / 1000, 6);
    expect(c.total).toBe(c.power);
    expect(printCost(50, 3600, {}).total).toBeUndefined();
  });
});
