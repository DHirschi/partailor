import { newStlPart, parseStl, parseStlPart, stlPartCode, type StlFeature } from "@partailor/core";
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
});
