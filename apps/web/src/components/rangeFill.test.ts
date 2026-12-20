import { describe, expect, it } from "vitest";
import { rangeFill } from "./rangeFill";

describe("rangeFill", () => {
  it("gives the filled share of the track", () => {
    expect(rangeFill(5, 0, 10)).toEqual({ "--fill": "50.0%" });
    expect(rangeFill(-3, 0, 10)).toEqual({ "--fill": "0.0%" });
    expect(rangeFill(30, 0, 10)).toEqual({ "--fill": "100.0%" });
    expect(rangeFill(1, 1, 1)).toEqual({ "--fill": "0.0%" });
    expect(rangeFill(Number.NaN, 0, 10)).toEqual({ "--fill": "0.0%" });
  });
});
