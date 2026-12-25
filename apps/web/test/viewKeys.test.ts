import { describe, expect, it } from "vitest";
import { turnView } from "../src/viewer/keys";

const angle = ([x, y]: number[]) => (Math.atan2(y!, x!) * 180) / Math.PI;
const length = (v: number[]) => Math.hypot(...v);

describe("the 3D view by keyboard", () => {
  it("turns around the upright axis, like dragging the model that way", () => {
    const from = [0, -100, 0] as const;
    const left = turnView([...from], "ArrowLeft")!;
    expect(angle(left) - angle([...from])).toBeCloseTo(15);
    expect(length(left)).toBeCloseTo(100);
    expect(turnView(left, "ArrowRight")!.map(Math.round)).toEqual([0, -100, 0]);
  });

  it("looks from above and below, but never over the top", () => {
    expect(turnView([0, -100, 0], "ArrowUp")![2]).toBeGreaterThan(20);
    let v: [number, number, number] = [10, -100, 0];
    for (let i = 0; i < 20; i++) v = turnView(v, "ArrowUp")!;
    expect(v[2]).toBeGreaterThan(99);
    expect(angle(v)).toBeCloseTo(angle([10, -100])); // still seen from the front
    for (let i = 0; i < 30; i++) v = turnView(v, "ArrowDown")!;
    expect(v[2]).toBeLessThan(-99);
  });

  it("zooms with plus and minus, and leaves other keys alone", () => {
    expect(length(turnView([0, -100, 0], "+")!)).toBeLessThan(90);
    expect(length(turnView([0, -100, 0], "=")!)).toBeLessThan(90);
    expect(length(turnView([0, -100, 0], "-")!)).toBeGreaterThan(110);
    expect(turnView([0, -100, 0], "Tab")).toBeUndefined();
    expect(turnView([0, -100, 0], "a")).toBeUndefined();
  });
});
