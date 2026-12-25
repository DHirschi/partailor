import { describe, expect, it } from "vitest";
import { parseCustomizer } from "../src/customizer.js";
import { addStlFeature, faceDown, isGeneratedStlPart, joinMesh, orientStlPart, quarterTurn, type Mat3, type StlPart, meshBlock, newStlPart, nextFeatureNumber, parseStlPart, splitMesh, stlPartCode, type StlFeature } from "../src/stlpart.js";
import { parseTranslations } from "../src/translations.js";

/** Triangle soup of an axis-aligned box, counter-clockwise seen from outside (as STL files have it). */
function box(min: number[], max: number[]): { positions: Float32Array } {
  const c = (i: number) => [i & 1 ? max[0]! : min[0]!, i & 2 ? max[1]! : min[1]!, i & 4 ? max[2]! : min[2]!];
  const quads = [
    [0, 2, 3, 1], // bottom (-z)
    [4, 5, 7, 6], // top (+z)
    [0, 1, 5, 4], // front (-y)
    [2, 6, 7, 3], // back (+y)
    [0, 4, 6, 2], // left (-x)
    [1, 3, 7, 5], // right (+x)
  ];
  const out: number[] = [];
  for (const [a, b, cc, d] of quads) out.push(...c(a!), ...c(b!), ...c(cc!), ...c(a!), ...c(cc!), ...c(d!));
  return { positions: new Float32Array(out) };
}

const features: StlFeature[] = [
  { kind: "hole", n: 1, pos: [0, 0, 10], dir: [0, 0, 1], thickness: 10 },
  { kind: "magnet", n: 1, pos: [5, 0, 0], dir: [0, 0, -1] },
  { kind: "screw", n: 1, pos: [0, -15, 5], dir: [0, -1, 0], thickness: 30 },
];

describe("meshBlock", () => {
  it("merges vertices, centres the part on x/y and sets it on the bed", () => {
    const { mesh, size } = meshBlock(box([100, 50, 3], [140, 80, 13]));
    expect(size).toEqual([40, 30, 10]);
    expect(mesh.triangles).toBe(12);
    expect(mesh.openEdges).toBe(0);
    expect(mesh.block).toContain("[-20,-15,0]");
    expect(mesh.block).toContain("[20,15,10]");
    expect(mesh.block.match(/\[-?\d+,-?\d+,-?\d+\]/g)!.length).toBe(8 + 12);
  });

  it("reverses the winding for OpenSCAD", () => {
    const { mesh } = meshBlock({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) });
    expect(mesh.block).toContain("[0,2,1]");
    expect(mesh.openEdges).toBe(3);
  });

  it("drops degenerate triangles and refuses empty, broken or huge meshes", () => {
    expect(() => meshBlock({ positions: new Float32Array([0, 0, 0, 0, 0, 0, 1, 1, 1]) })).toThrow("empty");
    expect(() => meshBlock({ positions: new Float32Array(0) })).toThrow("empty");
    expect(() => meshBlock({ positions: new Float32Array([0, 0, NaN, 1, 0, 0, 0, 1, 0]) })).toThrow("invalid");
    expect(() => meshBlock({ positions: new Float32Array(9 * 250_001) })).toThrow("too_big");
  });
});

describe("adapted STL part code", () => {
  const base = newStlPart("bracket.stl", box([0, 0, 0], [40, 30, 10]));
  const part = parseStlPart(base.code)!;
  const code = stlPartCode({ ...part, features });

  it("reads back what it wrote", () => {
    expect(part.name).toBe("bracket.stl");
    expect(parseStlPart(code)!.features).toEqual(features);
    expect(isGeneratedStlPart(code)).toBe(true);
    expect(isGeneratedStlPart(code.replace("difference() {", "difference() { // mine"))).toBe(false);
    expect(parseStlPart("cube(1);")).toBeUndefined();
  });

  it("gives each feature a Customizer group with sliders for its position", () => {
    const params = parseCustomizer(code);
    expect([...new Set(params.map((p) => p.group))]).toEqual(["Hole 1", "Magnet 1", "Screw 1"]);
    const x = params.find((p) => p.name === "screw1_y")!;
    expect(x).toMatchObject({ type: "number", default: -15, min: -20, max: 20 });
    expect(params.find((p) => p.name === "hole1_depth")).toMatchObject({ default: 11 });
    expect(params.some((p) => p.name.endsWith("_dir"))).toBe(false);
  });

  it("translates every shown text and labels every parameter", () => {
    const de = parseTranslations(code, "de");
    const en = parseTranslations(code, "en");
    for (const p of parseCustomizer(code)) {
      expect(en[p.name], p.name).toBeTruthy();
      for (const text of [p.name, p.group, p.description, ...(p.type === "enum" ? p.options.map((o) => o.label) : [])])
        if (text && !/^M\d/.test(text) && !/^Position [XYZ]/.test(text)) expect(de[text], text).toBeTruthy();
    }
    expect(de["Hole 1"]).toBe("Loch 1");
  });

  it("hides the mesh behind one line and puts it back", () => {
    const { code: short, mesh } = splitMesh(code);
    expect(short.length).toBeLessThan(code.length);
    expect(short).toMatch(/^\/\/ @mesh \(imported model with 12 triangles/m);
    expect(joinMesh(short, mesh)).toBe(code);
    expect(joinMesh(short.replace(/^\/\/ @mesh \(.*\)$/m, ""), mesh)).toContain("module stl_model()");
    expect(splitMesh("cube(1);")).toEqual({ code: "cube(1);" });
    expect(joinMesh(code, mesh)).toBe(code);
  });

  it("keeps parts from before the list of magnet sizes as they were", () => {
    // Without the mark their code is the old one, so they still count as generated and take new features.
    expect(code).not.toContain("magnet1_size");
    expect(code).toContain("magnet1_d = 10;");
  });

  it("offers magnets and bearings by size, or with your own", () => {
    const at = { pos: [0, 0, 10] as [number, number, number], dir: [0, 0, 1] as [number, number, number], thickness: 10 };
    const list = addStlFeature(addStlFeature(features, { kind: "magnet", ...at }), { kind: "bearing", ...at });
    expect(list.slice(3)).toMatchObject([{ kind: "magnet", n: 2 }, { kind: "bearing", n: 1 }]);
    const next = stlPartCode({ ...part, features: list });
    expect(isGeneratedStlPart(next)).toBe(true);
    const params = parseCustomizer(next);
    const p = (name: string) => params.find((x) => x.name === name)!;
    expect(p("magnet2_size")).toMatchObject({ type: "enum", default: "magnet10x3" });
    expect(p("magnet2_d").showIf).toBe('magnet2_size == "custom"');
    expect(p("bearing1_size")).toMatchObject({ type: "enum", default: "608" });
    expect(p("bearing1_fit")).toMatchObject({ default: "press" });
    const [en, de] = [parseTranslations(next, "en"), parseTranslations(next, "de")];
    for (const x of params) {
      expect(en[x.name], x.name).toBeTruthy();
      for (const text of [x.name, x.group, x.description, ...(x.type === "enum" ? x.options.map((o) => o.label) : [])])
        if (text && /[a-z]{3}/i.test(text) && !/^Position [XYZ]/.test(text)) expect(de[text], text).toBeTruthy();
    }
    expect(de["Bearing 1"]).toBe("Kugellager 1");
  });

  it("numbers new features after the highest of their kind", () => {
    expect(nextFeatureNumber(features, "hole")).toBe(2);
    expect(nextFeatureNumber([], "screw")).toBe(1);
    expect(nextFeatureNumber([...features, { ...features[0]!, n: 4 }], "hole")).toBe(5);
  });
});

describe("orienting an adapted STL", () => {
  const apply = (m: Mat3, v: number[]) => [0, 1, 2].map((r) => m[r * 3]! * v[0]! + m[r * 3 + 1]! * v[1]! + m[r * 3 + 2]! * v[2]!);

  it("turns any face normal face-down", () => {
    for (const n of [[1, 0, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 2, 3], [-0.3, 0.2, -0.9]]) {
      const len = Math.hypot(...n);
      const r = apply(faceDown(n), n.map((x) => x / len));
      expect(r[0]).toBeCloseTo(0);
      expect(r[1]).toBeCloseTo(0);
      expect(r[2]).toBeCloseTo(-1);
    }
  });

  it("rotates the mesh and the features together and sets the part on the bed again", () => {
    const part = parseStlPart(newStlPart("plate", box([0, 0, 0], [40, 30, 10])).code)!;
    const withHole = { ...part, features: [{ kind: "hole" as const, n: 1, pos: [10, 0, 10] as [number, number, number], dir: [0, 0, 1] as [number, number, number], thickness: 10 }] };
    // Stand it on its long side: the front (-y) face goes down.
    const up = orientStlPart(withHole, faceDown([0, -1, 0]));
    expect(up.size).toEqual([40, 10, 30]);
    expect(up.features[0]!.dir).toEqual([0, -1, 0]);
    expect(up.features[0]!.pos).toEqual([10, -5, 15]);
    expect(up.mesh).toContain("[-20,-5,0]");
    expect(up.mesh).toContain("[20,5,30]");
    // Four quarter turns about z change nothing.
    let p: StlPart = withHole;
    for (let i = 0; i < 4; i++) p = orientStlPart(p, quarterTurn(2));
    expect(p.mesh).toBe(withHole.mesh);
    expect(p.features).toEqual(withHole.features);
  });
});
