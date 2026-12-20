import { describe, expect, it } from "vitest";
import { legacyCosts } from "./costs";

const memory = (init: Record<string, string> = {}): Storage => {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
};

describe("costs from the old browser-only settings", () => {
  it("is nothing without them, and survives a broken entry", () => {
    expect(legacyCosts(memory())).toBeUndefined();
    expect(legacyCosts(memory({ "partailor.filamentPrices": "{" }))).toBeUndefined();
  });

  it("takes prices, electricity and wear, and hands the power on", () => {
    const old = { perKg: { PLA: 17.5, PETG: -1 }, currency: "CHF", perKwh: 0.3, watts: 150, perHour: 0.2 };
    expect(legacyCosts(memory({ "partailor.filamentPrices": JSON.stringify(old) }))).toEqual({
      costs: { currency: "CHF", perKg: { PLA: 17.5 }, perKwh: 0.3, upkeepPerHour: 0.2 },
      watts: 150,
    });
  });
});
