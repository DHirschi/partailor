import { describe, expect, it } from "vitest";
import { arrange, footprint, placeMesh, plateOrigin } from "../src/plate.js";
import { buildModelSettings } from "../src/threemf.js";

describe("plate", () => {
  it("puts small pieces in rows on one plate", () => {
    const placed = arrange([[50, 30], [50, 40], [50, 30]]);
    expect(placed.every((p) => p.plate === 0)).toBe(true);
    expect(placed[1]).toEqual({ plate: 0, x: 8, y: 8 }); // deepest first
    expect(placed[0]!.x).toBeGreaterThan(8);
  });
  it("starts a new row and a new plate when full", () => {
    const placed = arrange(Array.from({ length: 5 }, () => [110, 110] as [number, number]));
    expect(placed.map((p) => p.plate)).toEqual([0, 0, 0, 0, 1]);
    expect(placed[2]).toEqual({ plate: 0, x: 8, y: 124 });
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
