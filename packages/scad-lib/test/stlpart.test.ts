import { addStlFeature, findRoundHoles, newStlPart, parseStl, parseStlPart, sameHoles, stlHole, stlPartCode, stlPartMesh, type StlFeature } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { render } from "./render";

/** Binary STL of the code's output, rendered without the fit library's profile. */
async function stlOf(code: string): Promise<Uint8Array> {
  const { createOpenSCAD } = await import("openscad-wasm-prebuilt");
  const openscad = await createOpenSCAD({ noInitialRun: true, print: () => {}, printErr: () => {} });
  const inst = openscad.getInstance();
  inst.FS.writeFile("/in.scad", code);
  inst.callMain(["/in.scad", "--backend=manifold", "--export-format=binstl", "-o", "/out.stl"]);
  return inst.FS.readFile("/out.stl", { encoding: "binary" });
}

describe("adapted STL parts", () => {
  it("renders an imported block with a hole, a magnet pocket and a screw hole cut in", async () => {
    // A 40 × 30 × 10 block off-centre, as a downloaded STL might be.
    const stl = await stlOf("translate([100, 50, 3]) cube([40, 30, 10]);");
    const base = newStlPart("block", parseStl(stl));
    expect(base.openEdges).toBe(0);
    const part = parseStlPart(base.code)!;
    expect(part.size).toEqual([40, 30, 10]);

    const empty = await render(base.code);
    expect(empty.errors).toEqual([]);
    expect(empty.bbox!.min).toEqual([-20, -15, 0]);
    expect(empty.bbox!.max).toEqual([20, 15, 10]);

    const features: StlFeature[] = [
      { kind: "hole", n: 1, pos: [-10, 0, 10], dir: [0, 0, 1], thickness: 10 },
      { kind: "magnet", n: 1, pos: [10, 0, 0], dir: [0, 0, -1] },
      { kind: "screw", n: 1, pos: [0, -15, 5], dir: [0, -1, 0], thickness: 30 },
    ];
    const code = stlPartCode({ ...part, features });
    const r = await render(code);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bodies).toBe(1);
    expect(r.bbox!.size).toEqual([40, 30, 10]);

    // Each cut really removes material: a small probe inside it meets nothing, one beside it does.
    const probe = (at: [number, number, number]) =>
      render(code.replace(/difference\(\) \{[\s\S]*?\n\}\n/, (m) => `intersection() {\n  translate([${at.join(", ")}]) cube(1, center = true);\n${m}}\n`));
    for (const inside of [[-10, 0, 5], [10, 0, 1.5], [0, -10, 5], [0, 10, 5]] as const) expect((await probe([...inside])).bbox, `${inside}`).toBeUndefined();
    expect((await probe([15, 10, 5])).bbox).toBeDefined();
  });

  it("orients cuts along any surface normal", async () => {
    const stl = await stlOf("cube([20, 20, 20]);");
    const part = parseStlPart(newStlPart("cube", parseStl(stl)).code)!;
    const s = Math.SQRT1_2;
    // A slanted cut through an edge still renders as one body.
    const code = stlPartCode({ ...part, features: [{ kind: "hole", n: 1, pos: [10, 0, 10], dir: [s, 0, s], thickness: 5 }] });
    const r = await render(code);
    expect(r.errors).toEqual([]);
    expect(r.bodies).toBe(1);
  });

  it("cuts a bearing's pocket with a hole for the shaft behind it, and magnets by size", async () => {
    const part = parseStlPart(newStlPart("cube", parseStl(await stlOf("cube([60, 40, 10]);"))).code)!;
    const top = { dir: [0, 0, 1] as [number, number, number], thickness: 10 };
    const code = stlPartCode({ ...part, features: addStlFeature(addStlFeature([], { kind: "bearing", pos: [-15, 0, 10], ...top }), { kind: "magnet", pos: [15, 0, 10], ...top }) });
    const solid = async (at: [number, number, number], defines: string[] = []) =>
      !!(await render(code.replace(/difference\(\) \{[\s\S]*?\n\}\n/, (m) => `intersection() {\n  translate([${at.join(", ")}]) cube(0.5, center = true);\n${m}}\n`), { defines })).bbox;
    const r = await render(code);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bodies).toBe(1);
    // 608: 22 mm wide and 7 mm deep, then 15 mm for the shaft and the inner ring.
    expect(await solid([-5, 0, 4])).toBe(false);
    expect(await solid([-5, 0, 2])).toBe(true);
    expect(await solid([-15, 0, 1])).toBe(false);
    expect(await solid([-15, 0, 1], ["-D", "bearing1_shaft=false"])).toBe(true);
    expect(await solid([-7, 0, 4], ["-D", 'bearing1_size="625"'])).toBe(true);
    // Magnet 10 × 3, then an own size.
    expect(await solid([19, 0, 8])).toBe(false);
    expect(await solid([19, 0, 6])).toBe(true);
    expect(await solid([24, 0, 8], ["-D", 'magnet1_size="custom"', "-D", "magnet1_d=20"])).toBe(false);
  });

  it("makes holes of the model wider or smaller, equal ones together, and leaves the others alone", async () => {
    const stl = await stlOf("difference() { cube([60, 30, 10]); for (x = [10, 30]) translate([x, 15, -1]) cylinder(d = 5, h = 12, $fn = 64); translate([50, 15, -1]) cylinder(d = 3, h = 12, $fn = 64); }");
    const part = parseStlPart(newStlPart("plate", parseStl(stl)).code)!;
    const holes = findRoundHoles(stlPartMesh(part));
    expect(holes).toHaveLength(3);
    const first = stlHole(holes.find((h) => h.diameter > 4)!);
    const [f] = addStlFeature([], { kind: "hole", pos: first.pos, dir: first.dir, holes: [first] });
    const both = { ...f!, holes: [first, ...sameHoles(f!, holes, [f!])] };
    const code = stlPartCode({ ...part, features: [both] });
    // Measured in the result: the narrowest is the 3 mm hole, which nothing was asked of.
    const measured = async (d: number) => findRoundHoles({ positions: (await render(code.replace("hole1_d = 5;", `hole1_d = ${d};`))).positions! }).map((h) => h.clear).sort((x, y) => x - y);
    const r = await render(code);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bodies).toBe(1);
    expect(r.bbox!.size).toEqual([60, 30, 10]);
    expect(both.holes).toHaveLength(2);
    for (const d of [4, 5, 8]) {
      const [small, ...changed] = await measured(d);
      expect(small).toBeCloseTo(3, 1);
      expect(changed).toHaveLength(2);
      for (const c of changed) {
        expect(c).toBeGreaterThan(d);
        expect(c).toBeLessThan(d + 0.6);
      }
    }
  });
});
