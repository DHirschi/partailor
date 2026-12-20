import { describe, expect, it } from "vitest";
import { costRates, DEFAULT_LIFE_HOURS, hasNoCosts, normalizeCosts, wearPerHour } from "../src/costs.js";
import { DEFAULT_WATTS, printCost } from "../src/filament.js";

describe("cost settings", () => {
  it("cleans input and drops unknown fields", () => {
    expect(normalizeCosts({ currency: " CHF ", perKg: { PLA: 18, Wood: 5 }, perKwh: 0.3, lifeHours: "" , x: 1 })).toEqual({ currency: "CHF", perKg: { PLA: 18 }, perKwh: 0.3 });
    expect(() => normalizeCosts({ perKwh: 50 })).toThrow(/perKwh/);
    expect(() => normalizeCosts({ lifeHours: 0 })).toThrow(/lifeHours/);
    expect(() => normalizeCosts(null)).toThrow();
  });

  it("spreads the printer's price over its life and adds upkeep", () => {
    expect(wearPerHour({ currency: "€", perKg: {} })).toBeUndefined();
    expect(wearPerHour({ currency: "€", perKg: {}, printerPrice: 1000 })).toBeCloseTo(1000 / DEFAULT_LIFE_HOURS, 9);
    expect(wearPerHour({ currency: "€", perKg: {}, printerPrice: 1000, lifeHours: 2000, upkeepPerHour: 0.1 })).toBeCloseTo(0.6, 9);
  });

  it("gives the rates for a material and a printer", () => {
    const c = normalizeCosts({ perKg: { PLA: 20 }, perKwh: 0.4, upkeepPerHour: 0.2 });
    expect(costRates(c, "PLA", 200)).toEqual({ perKg: 20, perKwh: 0.4, watts: 200, perHour: 0.2 });
    expect(costRates(c, "TPU")).toEqual({ perKwh: 0.4, watts: DEFAULT_WATTS, perHour: 0.2 });
    expect(printCost(100, 3600, costRates(c, "PLA", 200)).total).toBeCloseTo(2 + 0.08 + 0.2, 9);
  });

  it("knows when nothing is set up", () => {
    expect(hasNoCosts({ currency: "€", perKg: {}, lifeHours: 3000 })).toBe(true);
    expect(hasNoCosts({ currency: "€", perKg: {}, perKwh: 0.3 })).toBe(false);
  });
});
