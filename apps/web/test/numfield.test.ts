import { describe, expect, it } from "vitest";
import { parseNumber } from "../src/components/NumField";

describe("parseNumber", () => {
  it("accepts dot and comma decimals", () => {
    expect(parseNumber("12")).toBe(12);
    expect(parseNumber("12.5")).toBe(12.5);
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber(" -3 ")).toBe(-3);
    expect(parseNumber(".5")).toBe(0.5);
  });

  it("treats empty and half-typed input as not a number yet", () => {
    for (const s of ["", "-", "abc", "1e3", "1,2,3"]) expect(parseNumber(s)).toBeUndefined();
  });
});
