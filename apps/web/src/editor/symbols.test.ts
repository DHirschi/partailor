import { expect, it } from "vitest";
import { contextAt, foldRanges, paramNames, variables, visibleSymbols } from "./symbols";

/** The context at the | in the code. */
const at = (code: string) => contextAt(code.slice(0, code.indexOf("|")));

it("knows where a name is being typed", () => {
  expect(at("a = 1;\ncy|")).toEqual({ word: "cy" });
  expect(at("x = $f|")).toEqual({ word: "$f" });
  for (const none of ["// cy|", "/* a\ncy|", 's = "cy|', "module cy|", "function f|", "module clip(wi|", "a.x|", "x = 12|", "x = 1e|"]) expect(at(none), none).toBeUndefined();
  expect(at('s = "a\\"b"; cy|')).toEqual({ word: "cy" });
});

it("knows the call around it and which parameters are there", () => {
  expect(at("cylinder(|")).toEqual({ word: "", call: { name: "cylinder", used: [], start: true } });
  expect(at("cylinder(h = 3, d1 = f(2, x = 1), ce|")).toEqual({ word: "ce", call: { name: "cylinder", used: ["h", "d1"], start: true } });
  expect(at("cylinder(h = wi|")).toEqual({ word: "wi", call: { name: "cylinder", used: ["h"], start: false } });
  expect(at("translate([a, b|")).toEqual({ word: "b" });
  expect(at("if (a|")).toEqual({ word: "a" });
  expect(at("clip(1) { cube(s|")).toMatchObject({ call: { name: "cube" } });
  // What stands behind the cursor counts as used, too.
  expect(contextAt("cube(", "center = true);")).toMatchObject({ call: { used: ["center"] } });
});

it("knows the file of an include", () => {
  expect(at("include <|")).toEqual({ word: "", file: true });
  expect(at("use <BOSL2/st|")).toEqual({ word: "BOSL2/st", file: true });
  expect(at("a = b <c|")).toEqual({ word: "c" });
});

it("splits parameters", () => {
  expect(paramNames('d, h = [1, 2], s = "a,b", $fn = f(1, 2)')).toEqual([{ name: "d" }, { name: "h", value: "[1, 2]" }, { name: "s", value: '"a,b"' }, { name: "$fn", value: "f(1, 2)" }]);
  expect(paramNames("")).toEqual([]);
});

it("finds a part's own variables, not parameters", () => {
  expect(variables("width = 3; // a = 1\n$fn = 8;\nmodule m(a = 1) { inner = 2; }\nif (x == 2) cube(1);\ncube(size = 2);")).toEqual(["width", "$fn", "inner"]);
});

const files: Record<string, string> = {
  "a.scad": "include <sub/b.scad>\nuse <c.scad>\nmodule a() {}\nmodule _hidden() {}\nsize = 1;",
  "sub/b.scad": "include <near.scad>\nmodule b() {}",
  "sub/near.scad": "function near(x) = x;",
  "c.scad": "use <d.scad>\nmodule c() {}",
  "d.scad": "module d() {}",
};
const names = async (code: string) => (await visibleSymbols(code, async (p) => files[p])).map((s) => s.name);

it("offers what the code and its includes define, as OpenSCAD sees it", async () => {
  expect(await names("include <a.scad>\nmodule _mine() {}\nw = 1;")).toEqual(["_mine", "w", "a", "b", "near", "c"]);
  expect(await names("use <c.scad>")).toEqual(["c"]);
  expect(await names("include <missing.scad>\ninclude <a.scad>\ninclude <a.scad>\nmodule a(x) {}")).toEqual(["a", "b", "near", "c"]);
});

const folds = (code: string) => foldRanges(code).map((r) => [r.line, code.slice(r.from, r.to)]);

it("folds blocks, long comments and nothing on one line", () => {
  expect(folds("module a() {\n  cube([1,\n    2]);\n}\ncube([1, 2]);")).toEqual([[1, "\n  cube([1,\n    2]);\n"], [2, "[1,\n    2]"]]);
  expect(folds("// { \n/* a\n [ */\nx = [\n 1\n];")).toEqual([[2, "\n [ "], [4, "\n 1\n"]]);
  expect(folds("// @i18n de\n// a => b\n// c => d\ncube(1);\n// x\n// y")).toEqual([[1, "\n// a => b\n// c => d"]]);
  expect(folds("if (a) {\n} else {\n b();\n}")).toEqual([[1, "\n"], [2, "\n b();\n"]]);
  expect(folds("module a() {\n open")).toEqual([]);
});
