import { describe, expect, it } from "vitest";
import { DEFAULT_PRINT, lineWidth } from "@partailor/core";
import { sectionRegions, shapesArea, slice, toShapes } from "./sectionCap";

/** Triangles of an axis-aligned box from `a` to `b`. */
function box(a: [number, number, number], b: [number, number, number]): number[] {
  const c = (i: number) => [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]];
  const quads = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]];
  return quads.flatMap(([p, q, r, s]) => [p, q, r, p, r, s].flatMap((i) => c(i!)));
}
const mesh = (...boxes: number[][]) => new Float32Array(boxes.flat());

describe("section cap", () => {
  const cube = mesh(box([0, 0, 0], [20, 20, 20]));

  it("cuts a cube into a square", () => {
    expect(shapesArea(toShapes(slice(cube, 2, 10)))).toBeCloseTo(400, 1);
    expect(shapesArea(toShapes(slice(cube, 0, 5)))).toBeCloseTo(400, 1);
  });

  it("keeps a hole as a hole", () => {
    // A 20 mm frame around an 8 mm square hole, made of four bars.
    const frame = mesh(box([0, 0, 0], [20, 6, 10]), box([0, 14, 0], [20, 20, 10]), box([0, 6, 0], [6, 14, 10]), box([14, 6, 0], [20, 14, 10]));
    const shapes = toShapes(slice(frame, 2, 5));
    expect(shapesArea(shapes)).toBeCloseTo(400 - 64, 0);
  });

  it("fills walls solid and the core with infill", () => {
    const wall = DEFAULT_PRINT.walls * lineWidth();
    const { solid, sparse } = sectionRegions(cube, 2, 10, DEFAULT_PRINT);
    expect(shapesArea(sparse)).toBeCloseTo((20 - 2 * wall) ** 2, 0);
    expect(shapesArea(solid) + shapesArea(sparse)).toBeCloseTo(400, 0);
  });

  it("draws the wider walls of a wider nozzle", () => {
    const { sparse } = sectionRegions(cube, 2, 10, DEFAULT_PRINT, 0.8);
    expect(shapesArea(sparse)).toBeCloseTo((20 - 2 * DEFAULT_PRINT.walls * 0.82) ** 2, 0);
  });

  it("is solid within the bottom and top skins", () => {
    expect(sectionRegions(cube, 2, 0.3, DEFAULT_PRINT).sparse).toHaveLength(0);
    expect(sectionRegions(cube, 2, 19.5, DEFAULT_PRINT).sparse).toHaveLength(0);
  });

  it("shows the skins as bands in a vertical cut", () => {
    const wall = DEFAULT_PRINT.walls * lineWidth();
    const { sparse } = sectionRegions(cube, 0, 10, DEFAULT_PRINT);
    // Width shrinks by the walls; height by top (1 mm) and bottom (0.6 mm) skins, or the walls where larger.
    const height = 20 - Math.max(wall, 1) - Math.max(wall, 0.6);
    expect(shapesArea(sparse)).toBeCloseTo((20 - 2 * wall) * height, 0);
  });

  it("is all solid without print settings or at 100 % infill", () => {
    expect(sectionRegions(cube, 2, 10).sparse).toHaveLength(0);
    expect(sectionRegions(cube, 2, 10, { ...DEFAULT_PRINT, infill: 100 }).sparse).toHaveLength(0);
  });
});
