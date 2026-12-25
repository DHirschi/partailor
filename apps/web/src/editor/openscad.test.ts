import { expect, it } from "vitest";
import { openscad } from "./openscad";

/** Each coloured stretch as "text:style". */
function tokens(code: string): string[] {
  const out: string[] = [];
  openscad.parser.parse(code).iterate({ enter: (n) => void (n.name !== "Document" && out.push(`${code.slice(n.from, n.to)}:${n.name}`)) });
  return out;
}

it("tells comments, strings, numbers, keywords and functions apart", () => {
  expect(tokens('d = -2.5e1; // [1:5]')).toEqual(["d:variableName", "=:operator", "-:operator", "2.5e1:number", "// [1:5]:comment"]);
  expect(tokens('s = "a \\" b";')).toContain('"a \\" b":string');
  expect(tokens("module clip(x = true) { fit_hole($fn = 8); }")).toEqual(expect.arrayContaining(["module:keyword", "clip:variableName.function", "x:variableName", "true:atom", "fit_hole:variableName.function", "$fn:variableName.special"]));
  expect(tokens("if (len(v) >= 3) cube(1);")).toEqual(expect.arrayContaining(["if:keyword", ">=:operator", "cube:variableName.function"]));
});

it("shows what is included as a string", () => {
  expect(tokens("include <partailor.scad>\na = b < c;")).toEqual(expect.arrayContaining(["include:keyword", "<partailor.scad>:string", "<:operator"]));
});

it("keeps comments and strings going over lines, and marks Customizer groups", () => {
  expect(tokens("/* a\n b */ x")).toEqual(["/* a:comment", " b */:comment", "x:variableName"]);
  expect(tokens("/* [Size] */\nx")).toEqual(["/* [Size] */:docComment", "x:variableName"]);
  expect(tokens('"a\nb" x')).toEqual(['"a:string', 'b":string', "x:variableName"]);
});
