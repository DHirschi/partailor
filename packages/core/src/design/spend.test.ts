import { describe, expect, it } from "vitest";
import { addSpend, cleanLimit, dayKey, EMPTY_SPEND, overDailyLimit, spentToday } from "./spend.js";

describe("daily AI spending", () => {
  const day = (d: number, h = 12) => new Date(2026, 11, d, h);

  it("adds up per local day and keeps two weeks", () => {
    let log = EMPTY_SPEND;
    log = addSpend(log, 0.1, day(13, 1));
    log = addSpend(log, 0.25, day(13, 23));
    log = addSpend(log, -5, day(13));
    expect(spentToday(log, day(13))).toBeCloseTo(0.35);
    expect(spentToday(log, day(14))).toBe(0);
    for (let d = 1; d <= 20; d++) log = addSpend(log, 1, day(d));
    expect(Object.keys(log.days)).toHaveLength(14);
    expect(dayKey(day(5))).toBe("2026-12-05");
  });

  it("warns once today's spending reaches the amount", () => {
    const log = addSpend(EMPTY_SPEND, 2, day(13));
    expect(overDailyLimit(log, undefined, day(13))).toBe(false);
    expect(overDailyLimit(log, 2, day(13))).toBe(true);
    expect(overDailyLimit(log, 2.5, day(13))).toBe(false);
    expect(overDailyLimit(log, 2, day(14))).toBe(false);
  });

  it("takes an amount from a form field", () => {
    expect(cleanLimit("1,5")).toBe(1.5);
    expect(cleanLimit(3)).toBe(3);
    expect(cleanLimit("")).toBeUndefined();
    expect(cleanLimit(0)).toBeUndefined();
    expect(cleanLimit("abc")).toBeUndefined();
    expect(cleanLimit(null)).toBeUndefined();
  });
});
