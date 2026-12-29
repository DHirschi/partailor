import { describe, expect, it } from "vitest";
import { LATER, nextHold, putOff } from "./hold";

describe("does it still hold: later", () => {
  it("shows the next question while one is put off, and comes back to it", () => {
    const list = [{ of: "a" }, { of: "b" }];
    const later = putOff({}, "a", 1000);
    expect(nextHold(list, later, 1000)?.of).toBe("b");
    expect(nextHold(list, putOff(later, "b", 1000), 1000)).toBeUndefined();
    expect(nextHold(list, later, 1000 + LATER)?.of).toBe("a");
  });
  it("forgets what is over", () => {
    expect(putOff({ old: 5, open: 5000 }, "a", 1000)).toEqual({ open: 5000, a: 1000 + LATER });
  });
});
