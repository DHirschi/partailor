import { describe, expect, it } from "vitest";
import { wayBack, type PartState } from "../src/part/lastGood";

const good: PartState = { code: "cube(w);", values: { w: 10 } };

describe("the way back from a part that does not render", () => {
  it("leads to the values that last worked, however many changes ago", () => {
    expect(wayBack(good, { code: good.code, values: { w: 0 } }, false)).toEqual(good);
    expect(wayBack(good, { code: good.code, values: {} }, false)).toEqual(good);
  });

  it("leads back from new code as well, but never while it is being typed", () => {
    const now = { code: "cube(w", values: { w: 10 } };
    expect(wayBack(good, now, false)).toEqual(good);
    expect(wayBack(good, now, true)).toBeUndefined();
    // A slider moved with the code editor open is no typing.
    expect(wayBack(good, { code: good.code, values: { w: 0 } }, true)).toEqual(good);
  });

  it("does not exist when nothing worked yet or nothing changed (e.g. offline)", () => {
    expect(wayBack(undefined, good, false)).toBeUndefined();
    expect(wayBack(good, { code: good.code, values: { w: 10 } }, false)).toBeUndefined();
  });
});
