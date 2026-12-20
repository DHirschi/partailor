import { describe, expect, it } from "vitest";
import { stepValue } from "./StepButtons";

describe("stepValue", () => {
  it("steps without floating-point drift", () => {
    expect(stepValue(2.3, 1, 0.1)).toBe(2.4);
    expect(stepValue(0.3, -1, 0.1)).toBe(0.2);
    expect(stepValue(1.25, 1, 0.25)).toBe(1.5);
  });

  it("keeps the value's own precision", () => {
    expect(stepValue(24.25, 1, 1)).toBe(25.25);
  });

  it("stays within the range", () => {
    expect(stepValue(60, 1, 1, 5, 60)).toBe(60);
    expect(stepValue(5.05, -1, 0.1, 5, 60)).toBe(5);
  });

  it("steps a typed value beyond the range without jumping back into it", () => {
    expect(stepValue(70, -1, 1, 5, 60)).toBe(69);
    expect(stepValue(70, 1, 1, 5, 60)).toBe(70);
  });

  it("steps by one when the parameter has no step", () => {
    expect(stepValue(3, 1)).toBe(4);
  });
});
