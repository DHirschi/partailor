import { describe, expect, it } from "vitest";
import { findRoundHoles } from "../src/stlhole.js";

type P = [number, number, number];
const quad = (a: P, b: P, c: P, d: P) => [...a, ...b, ...c, ...a, ...c, ...d];

/** The wall of a hole along z, its facets facing the axis. `shift` moves the part of the wall from `half` turns on. */
function wall(r: number, z0: number, z1: number, { n = 48, turn = 1, x = 0, shift = 0 } = {}): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.round(n * turn); i++) {
    const dx = i >= n / 2 ? shift : 0;
    const at = (k: number, z: number): P => [x + dx + r * Math.cos((2 * Math.PI * k) / n), r * Math.sin((2 * Math.PI * k) / n), z];
    out.push(...quad(at(i, z0), at(i, z1), at(i + 1, z1), at(i + 1, z0)));
  }
  return out;
}
const flip = (p: number[]) => {
  const out: number[] = [];
  for (let i = 0; i < p.length; i += 9) out.push(...p.slice(i, i + 3), ...p.slice(i + 6, i + 9), ...p.slice(i + 3, i + 6));
  return out;
};
const find = (...parts: number[][]) => findRoundHoles({ positions: new Float32Array(parts.flat()) });
const floor = (z: number) => quad([-9, -9, z], [9, -9, z], [9, 9, z], [-9, 9, z]);

describe("findRoundHoles", () => {
  it("measures a hole", () => {
    const [hole, ...more] = find(wall(4, 0, 10, { x: 3 }));
    expect(more).toEqual([]);
    expect(hole!.diameter).toBeCloseTo(8, 2);
    expect(hole!.clear).toBeCloseTo(8 * Math.cos(Math.PI / 48), 2);
    expect(hole!.depth).toBeCloseTo(10, 2);
    expect(hole!.center[0]).toBeCloseTo(3, 2);
    expect(hole!.center[2]).toBeCloseTo(5, 2);
    expect(Math.abs(hole!.axis[2])).toBeCloseTo(1, 4);
    expect(hole!).toMatchObject({ through: true, round: 1 });
    expect(hole!.triangles).toHaveLength(96);
  });

  it("tells how much room there is in front of a hole", () => {
    const [free] = find(wall(4, 0, 10));
    expect(free!.ends.map((e) => e.open)).toEqual([true, true]);
    // Something hangs 6 mm above the upper end, its underside facing down.
    const [hole] = find(wall(4, 0, 10), flip(floor(16)));
    const up = hole!.ends[hole!.axis[2] > 0 ? 0 : 1];
    expect(up.open).toBe(true);
    expect(up.room).toBeCloseTo(6, 1);
  });

  it("tells the open end of a blind hole", () => {
    const [hole] = find(wall(4, 0, 10), floor(0));
    expect(hole!.through).toBe(false);
    expect(hole!.axis[2]).toBeCloseTo(1, 4);
    expect(find(wall(4, 0, 10), floor(10))[0]!.axis[2]).toBeCloseTo(-1, 4);
  });

  it("leaves out a wide section nothing can get into", () => {
    const ring = (r: number, R: number, z: number) => {
      const out: number[] = [];
      for (let i = 0; i < 48; i++) {
        const at = (rr: number, k: number): P => [rr * Math.cos((2 * Math.PI * k) / 48), rr * Math.sin((2 * Math.PI * k) / 48), z];
        out.push(...quad(at(r, i), at(R, i), at(R, i + 1), at(r, i + 1)));
      }
      return out;
    };
    const widths = (...parts: number[][]) => find(...parts).map((h) => Math.round(h.diameter)).sort((a, b) => a - b);
    const neck = [wall(2, 10, 15), flip(ring(2, 5, 10))];
    expect(widths(wall(2, 0, 5), ring(2, 5, 5), wall(5, 5, 10), ...neck)).toEqual([4, 4]);
    // The same behind a neck on one side only, with a floor.
    expect(widths(floor(5), wall(5, 5, 10), ...neck)).toEqual([4]);
    // A pocket close to a wall: a flat magnet still gets in from the side.
    expect(widths(floor(5), wall(5, 5, 10), flip(floor(14)))).toEqual([10]);
  });

  it("finds coarse holes down to an octagon, not a hexagon", () => {
    expect(find(wall(4, 0, 10, { n: 8 }))[0]!.diameter).toBeCloseTo(8, 2);
    expect(find(wall(4, 0, 10, { n: 6 }))).toEqual([]);
  });

  it("leaves pins, rounded corners and half round grooves out", () => {
    expect(find(flip(wall(4, 0, 10)))).toEqual([]);
    expect(find(wall(4, 0, 10, { turn: 0.25 }))).toEqual([]);
    expect(find(wall(4, 0, 10, { turn: 0.5 }))).toEqual([]);
  });

  it("says how much of the wall is there", () => {
    const [hole] = find(wall(4, 0, 10, { turn: 0.75 }));
    expect(hole!.round).toBeCloseTo(0.75, 1);
    expect(hole!.diameter).toBeCloseTo(8, 2);
  });

  it("joins two halves that do not share their corners", () => {
    const holes = find(wall(4, 0, 10, { shift: 0.003 }));
    expect(holes).toHaveLength(1);
    expect(holes[0]!.round).toBe(1);
  });

  it("keeps holes in a row apart", () => {
    expect(find(wall(4, 0, 5), wall(4, 20, 25), wall(2, 5, 9, { x: 12 })).map((h) => Math.round(h.diameter)).sort()).toEqual([4, 8, 8]);
  });

  it("does nothing with an empty mesh", () => {
    expect(find([])).toEqual([]);
  });
});
