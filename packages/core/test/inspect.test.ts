import { describe, expect, it } from "vitest";
import { noticeable, overhangs, thinWalls } from "../src/inspect.js";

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

  it("does not take a 45° edge for a thin wall, but a thin sloped wall", () => {
    /** A prism along x with the given outline (y, z), counter-clockwise seen from +x. */
    const prism = (o: [number, number][]) => {
      const out: number[] = [];
      const at = (x: number, k: number) => [x, ...o[(k + o.length) % o.length]!];
      for (let k = 0; k < o.length; k++) {
        // Short pieces: small faces right at the edge, as on a thread that ends in a flat rim.
        for (let x = 0; x < 20; x++) out.push(...at(x, k), ...at(x, k + 1), ...at(x + 1, k + 1), ...at(x, k), ...at(x + 1, k + 1), ...at(x + 1, k));
        if (k > 1) out.push(...at(20, 0), ...at(20, k - 1), ...at(20, k), ...at(0, 0), ...at(0, k), ...at(0, k - 1));
      }
      return new Float32Array(out);
    };
    // A flat top over a slope of 45°, with a small face next to the edge.
    expect(thinWalls(prism([[0, 0], [9.6, 9.6], [10, 10], [0, 10]])).count).toBe(0);
    expect(thinWalls(prism([[0, 0], [10, 10], [10, 10.6], [0, 0.6]])).count).toBeGreaterThan(0);
  });
});

it("leaves out findings too small to matter", () => {
  const speck = { flags: new Uint8Array([0, 1]), area: 0.4, count: 1 };
  expect(noticeable(speck, 0.5)).toEqual({ flags: new Uint8Array(2), area: 0, count: 0 });
  expect(noticeable(speck, 0.3)).toBe(speck);
});
