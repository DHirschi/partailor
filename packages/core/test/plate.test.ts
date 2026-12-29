import { describe, expect, it } from "vitest";
import { arrange, footprint, placeMesh, plateOrigin } from "../src/plate.js";
import { buildModelSettings } from "../src/threemf.js";

describe("plate", () => {
  it("puts small pieces in rows on one plate", () => {
    const placed = arrange([[50, 30], [50, 40], [50, 30]]);
    expect(placed.every((p) => p.plate === 0)).toBe(true);
    expect(placed[1]!.x).toBeLessThan(placed[0]!.x); // deepest first
  });
  it("starts a new row and a new plate when full", () => {
    const placed = arrange(Array.from({ length: 5 }, () => [110, 110] as [number, number]));
    expect(placed.map((p) => p.plate)).toEqual([0, 0, 0, 0, 1]);
    expect(placed[2]).toEqual({ plate: 0, x: 15, y: 131 });
  });
  it("puts what is on a plate in its middle", () => {
    expect(arrange([[50, 30]], [250, 210])).toEqual([{ plate: 0, x: 100, y: 90 }]);
    // Each plate on its own, an oversized piece too.
    const placed = arrange([[200, 200], [100, 100], [300, 50]]);
    expect(placed).toEqual([{ plate: 0, x: 28, y: 28 }, { plate: 1, x: 78, y: 78 }, { plate: 2, x: -22, y: 103 }]);
  });
  it("keeps clear of a corner the printer cannot use", () => {
    const corner: [number, number] = [18, 28];
    const sizes: [number, number][][] = [
      [[50, 30]],
      Array.from({ length: 5 }, () => [110, 110]),
      Array.from({ length: 60 }, () => [20, 10]),
      Array.from({ length: 200 }, (_, i) => [15 + (i % 4), 12]),
      [[238, 100], [238, 100]],
      [[100, 238], [100, 238]],
      [[225, 10], [220, 10], [100, 200]],
    ];
    for (const pieces of sizes) {
      const placed = arrange(pieces, 256, { corner });
      placed.forEach((p, i) => {
        const [w, d] = pieces[i]!;
        expect(p.x >= corner[0] || p.y >= corner[1], `${w} x ${d} at ${p.x}, ${p.y}`).toBe(true);
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.y).toBeGreaterThanOrEqual(0);
        expect(p.x + w).toBeLessThanOrEqual(256);
        expect(p.y + d).toBeLessThanOrEqual(256);
        placed.forEach((q, j) => {
          if (j <= i || q.plate !== p.plate) return;
          const [w2, d2] = pieces[j]!;
          expect(p.x + w <= q.x || q.x + w2 <= p.x || p.y + d <= q.y || q.y + d2 <= p.y).toBe(true);
        });
      });
    }
  });
  it("gives an oversized piece its own plate", () => {
    expect(arrange([[300, 50], [20, 20]]).map((p) => p.plate)).toEqual([1, 0]);
  });
  it("offsets plates in a grid", () => {
    expect(plateOrigin(0, 3)).toEqual([0, 0]);
    expect(plateOrigin(1, 3)).toEqual([256 * 1.2, 0]);
    expect(plateOrigin(2, 3)).toEqual([0, -256 * 1.2]);
  });
  it("moves a mesh to its spot", () => {
    const tri = new Float32Array([-5, -5, 2, 5, -5, 2, 0, 5, 4]);
    expect(footprint(tri)).toEqual([10, 10]);
    const m = placeMesh(tri, 20, 30);
    expect([...m.vertices.slice(0, 3)]).toEqual([20, 30, 0]);
  });
  it("writes plates into the Bambu settings", () => {
    const mesh = placeMesh(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 0, 0);
    const xml = buildModelSettings([{ name: "a", mesh }, { name: "b", mesh, plate: 1 }]);
    expect(xml).toContain('<metadata key="plater_id" value="2"/>');
    expect(xml.match(/<plate>/g)).toHaveLength(2);
    expect(buildModelSettings([{ name: "a", mesh }])).not.toContain("<plate>");
  });
});
