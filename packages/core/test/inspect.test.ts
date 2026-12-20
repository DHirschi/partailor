import { describe, expect, it } from "vitest";
import { overhangs, thinWalls } from "../src/inspect.js";

/** Triangle soup of an axis-aligned box, counter-clockwise seen from outside. */
function box(min: number[], max: number[]): number[] {
  const c = (i: number) => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
  const quads = [
    [0, 2, 3, 1], // bottom
    [4, 5, 7, 6], // top
    [0, 1, 5, 4], // front
    [2, 6, 7, 3], // back
    [0, 4, 6, 2], // left
    [1, 3, 7, 5], // right
  ];
  const out: number[] = [];
  for (const [a, b, cc, d] of quads) out.push(...c(a!), ...c(b!), ...c(cc!), ...c(a!), ...c(cc!), ...c(d!));
  return out;
}

describe("overhangs", () => {
  it("leaves a box on the bed alone", () => {
    expect(overhangs(new Float32Array(box([0, 0, 0], [10, 10, 10]))).count).toBe(0);
  });

  it("flags the underside of a floating ledge but not the bed", () => {
    // A T: a post on the bed and a plate on top that sticks out.
    const r = overhangs(new Float32Array([...box([4, 4, 0], [6, 6, 10]), ...box([0, 0, 10], [10, 10, 12])]));
    expect(r.count).toBe(2); // the plate's underside
    expect(r.area).toBeCloseTo(100);
  });

  it("lets 45° and less pass", () => {
    // A face whose normal points down by nz (and sideways); on a box so the bed is lower.
    const slope = (nz: number) => {
      const cy = nz, cz = Math.sqrt(1 - nz * nz);
      return [0, 0, 5, 10, 0, 5, 0, cy * 10, 5 + cz * 10];
    };
    const base = box([0, 0, 0], [1, 1, 1]);
    expect(overhangs(new Float32Array([...base, ...slope(-0.69)])).count).toBe(0);
    expect(overhangs(new Float32Array([...base, ...slope(-0.8)])).count).toBe(1);
    expect(overhangs(new Float32Array([...base, ...slope(-0.8)]), 60).count).toBe(0);
  });
});

describe("thinWalls", () => {
  it("flags a 0.5 mm plate but not a 2 mm one", () => {
    const thin = thinWalls(new Float32Array(box([0, 0, 0], [20, 20, 0.5])));
    expect(thin.count).toBe(4); // top and bottom (the narrow sides see 20 mm)
    expect(thin.area).toBeCloseTo(800);
    expect(thinWalls(new Float32Array(box([0, 0, 0], [20, 20, 2]))).count).toBe(0);
  });

  it("finds the thin part of a larger body", () => {
    // A thick block with a 0.4 mm fin on the side.
    const r = thinWalls(new Float32Array([...box([0, 0, 0], [10, 10, 10]), ...box([10, 4.8, 0], [15, 5.2, 10])]));
    const fin = [...r.flags.slice(12)];
    expect(fin.filter((f) => f).length).toBe(4); // the fin's two broad faces
    expect([...r.flags.slice(0, 12)].every((f) => !f)).toBe(true);
  });
});
