import { describe, expect, it } from "vitest";
import { groupParams, parseCustomizer, parseLiteral, toDefineArgs, toScadLiteral } from "../src/customizer.js";

const BOX = `include <BOSL2/std.scad>

/* [Box] */
// Inner width
// of the box (mm)
width = 40; // [10:0.5:120]
depth = 30; // [10:120]
height = 20;
style = "round"; // [round, flat]
wall = 2; // [1.2:Thin, 2:Normal, 3:Strong]
lid = true;
label = "Screws"; // 12
size = [10, 20, 5]; // [0:100]

/* [Hidden] */
$fn = 64;
eps = 0.01;

/* [Fit] */
clearance = width / 100;
fit = "slide"; // [loose, slide, press]

module box() { cube([width, depth, height]); }
after = 5;
`;

describe("parseCustomizer", () => {
  it("leaves names that every JavaScript object has alone", () => {
    const params = parseCustomizer("constructor = 5;\ntoString = 1;\n__proto__ = 2;\nwidth = 3;\n");
    expect(params.map((p) => p.name)).toEqual(["width"]);
    expect(toDefineArgs(params, {})).toEqual([]);
  });

  const params = parseCustomizer(BOX);
  const byName = Object.fromEntries(params.map((p) => [p.name, p]));

  it("finds literal top-level parameters in order", () => {
    expect(params.map((p) => p.name)).toEqual(["width", "depth", "height", "style", "wall", "lid", "label", "size", "fit"]);
  });

  it("reads sliders with and without step", () => {
    expect(byName.width).toMatchObject({ type: "number", default: 40, min: 10, step: 0.5, max: 120, group: "Box" });
    expect(byName.depth).toMatchObject({ type: "number", min: 10, max: 120 });
    expect(byName.height).toMatchObject({ type: "number", default: 20 });
    expect(byName.height).not.toHaveProperty("min");
  });

  it("joins comment lines above into a description", () => {
    expect(byName.width?.description).toBe("Inner width of the box (mm)");
    expect(byName.depth?.description).toBeUndefined();
  });

  it("reads dropdowns with plain and labelled options", () => {
    expect(byName.style).toMatchObject({
      type: "enum",
      default: "round",
      options: [{ value: "round", label: "round" }, { value: "flat", label: "flat" }],
    });
    expect(byName.wall).toMatchObject({
      type: "enum",
      default: 2,
      options: [{ value: 1.2, label: "Thin" }, { value: 2, label: "Normal" }, { value: 3, label: "Strong" }],
    });
  });

  it("reads booleans, strings with max length and vectors", () => {
    expect(byName.lid).toMatchObject({ type: "boolean", default: true });
    expect(byName.label).toMatchObject({ type: "string", default: "Screws", maxLength: 12 });
    expect(byName.size).toMatchObject({ type: "vector", default: [10, 20, 5], min: 0, max: 100 });
  });

  it("skips hidden groups, expressions and anything after a module", () => {
    expect(byName.$fn).toBeUndefined();
    expect(byName.eps).toBeUndefined();
    expect(byName.clearance).toBeUndefined();
    expect(byName.after).toBeUndefined();
    expect(byName.fit).toMatchObject({ type: "enum", group: "Fit" });
  });

  it("records the source line", () => {
    expect(byName.width?.line).toBe(6);
  });

  it("groups parameters", () => {
    expect([...groupParams(params).keys()]).toEqual(["Box", "Fit"]);
  });

  it("ignores assignments inside multi-line block comments", () => {
    expect(parseCustomizer("/*\nx = 1;\n*/\ny = 2;").map((p) => p.name)).toEqual(["y"]);
  });
});

describe("literals", () => {
  it("parses literals and rejects expressions", () => {
    expect(parseLiteral("-1.5")).toBe(-1.5);
    expect(parseLiteral(".5")).toBe(0.5);
    expect(parseLiteral('"a \\"b\\""')).toBe('a "b"');
    expect(parseLiteral("[1, 2.5]")).toEqual([1, 2.5]);
    expect(parseLiteral("a + 1")).toBeUndefined();
    expect(parseLiteral("[a, 1]")).toBeUndefined();
  });

  it("serialises values safely", () => {
    expect(toScadLiteral(0.1 + 0.2)).toBe("0.3");
    expect(toScadLiteral('say "hi" \\')).toBe('"say \\"hi\\" \\\\"');
    expect(toScadLiteral([1, 2])).toBe("[1, 2]");
    expect(toScadLiteral(false)).toBe("false");
    expect(() => toScadLiteral(NaN)).toThrow();
  });

  it("builds -D args only for changed values", () => {
    const params = parseCustomizer(BOX);
    expect(toDefineArgs(params, { width: 40, depth: 50, style: "flat", size: [10, 20, 5] })).toEqual([
      "-D", "depth=50",
      "-D", 'style="flat"',
    ]);
  });
});

describe("parseCustomizer and braces", () => {
  it("leaves out assignments inside braces, but not after them or after braces in texts", () => {
    const code = 'a = 1; // {\nlabel = "{";\ntranslate([0, 0, 0]) {\n  inner = 7; // [1:20]\n}\nb = 2;\n';
    expect(parseCustomizer(code).map((p) => p.name)).toEqual(["a", "label", "b"]);
  });
});

describe("string escapes", () => {
  it("survive reading and writing", () => {
    for (const raw of ['"one\\ntwo"', '"a\\tb"', '"say \\"hi\\""', '"back\\\\slash n"']) expect(toScadLiteral(parseLiteral(raw)!)).toBe(raw);
    expect(parseLiteral('"one\\ntwo"')).toBe("one\ntwo");
    expect(parseLiteral('"\\u00e4\\x41\\U01f600"')).toBe("äA😀");
  });
});
