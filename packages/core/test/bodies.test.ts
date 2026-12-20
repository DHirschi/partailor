import { describe, expect, it } from "vitest";
import { floatingBodies, floatingReport, indexMesh, splitBodies } from "../src/mesh.js";

/** Axis-aligned box as a triangle soup, outward-facing (or inward for a cavity). */
function box(min: number[], max: number[], inward = false): number[] {
  const [x0, y0, z0] = min as [number, number, number];
  const [x1, y1, z1] = max as [number, number, number];
  const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const faces = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [0, 4, 7, 3]];
  const out: number[] = [];
  for (const [a, b, cc, d] of faces as [number, number, number, number][]) {
    for (const tri of [[a, b, cc], [a, cc, d]]) {
      const t = inward ? [tri[0]!, tri[2]!, tri[1]!] : tri;
      for (const i of t) out.push(...c[i]!);
    }
  }
  return out;
}
const mesh = (...soups: number[][]) => indexMesh({ positions: new Float32Array(soups.flat()) });

describe("splitBodies", () => {
  it("keeps a single body as is", () => {
    const m = mesh(box([0, 0, 0], [10, 10, 10]));
    expect(splitBodies(m)).toEqual([m]);
  });

  it("splits separate pieces, left to right", () => {
    const bodies = splitBodies(mesh(box([20, 0, 0], [30, 5, 5]), box([0, 0, 0], [10, 10, 10])));
    expect(bodies).toHaveLength(2);
    expect(bodies[0]!.vertices[0]! < 15).toBe(true);
    expect(bodies[1]!.vertices.every((v, i) => i % 3 !== 0 || v >= 20)).toBe(true);
    expect(bodies.map((b) => b.triangles.length / 3)).toEqual([12, 12]);
  });

  it("keeps an inner cavity with the body around it", () => {
    const bodies = splitBodies(mesh(box([0, 0, 0], [10, 10, 10]), box([2, 2, 2], [8, 8, 8], true), box([20, 0, 0], [25, 5, 5])));
    expect(bodies.map((b) => b.triangles.length / 3)).toEqual([24, 12]);
  });

  it("leaves a part with too many pieces whole", () => {
    const pieces = Array.from({ length: 40 }, (_, i) => box([i * 3, 0, 0], [i * 3 + 1, 1, 1]));
    expect(splitBodies(mesh(...pieces))).toHaveLength(1);
  });
});

describe("floatingBodies", () => {
  const soup = (...soups: number[][]) => ({ positions: new Float32Array(soups.flat()) });

  it("finds pieces that do not rest on the build plate", () => {
    // a box with a loose ring of wall above a cut, like a groove cut through the wall
    const floating = floatingBodies(soup(box([0, 0, 0], [80, 50, 26]), box([0, 0, 28.8], [80, 50, 30])));
    expect(floating).toHaveLength(1);
    expect(floating[0]!.above).toBeCloseTo(28.8, 3);
    expect(floating[0]!.size.map((n) => Math.round(n * 10) / 10)).toEqual([80, 50, 1.2]);
    expect(floatingReport(floating)[0]).toMatch(/^ERROR: A separate piece \(80\.0 × 50\.0 × 1\.2 mm\) floats 28\.8 mm above the build plate/);
  });

  it("accepts pieces side by side on the plate, a single body, and an empty model", () => {
    expect(floatingBodies(soup(box([0, 0, 0], [10, 10, 10]), box([20, 0, 0], [30, 5, 2])))).toEqual([]);
    expect(floatingBodies(soup(box([0, 0, 5], [10, 10, 10])))).toEqual([]);
    expect(floatingBodies(soup())).toEqual([]);
    // within the tolerance counts as on the plate
    expect(floatingBodies(soup(box([0, 0, 0], [10, 10, 10]), box([20, 0, 0.02], [30, 5, 2])))).toEqual([]);
  });
});
