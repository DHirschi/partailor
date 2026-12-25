import { expect, it } from "vitest";
import { editorLines, problemsOf } from "./problems";

const MESH_BEGIN = "// @mesh begin";
const MESH_END = "// @mesh end";

const at = (line: number, file = "/work/input.scad") => `in file ${file}, line ${line}`;
const lib = "/libraries/partailor.scad";

it("reads the line of errors and warnings in the part's own code", () => {
  const p = problemsOf([`ERROR: Parser error: syntax error ${at(2)}`], [`WARNING: Ignoring unknown variable "foo" ${at(1, "input.scad")}`, "WARNING: odd"], "a\nb");
  expect(p.map((x) => [x.severity, x.line])).toEqual([["error", 2], ["warning", 1], ["warning", undefined]]);
  expect(p[0]!.text).toBe("ERROR: Parser error: syntax error in line 2");
  expect(p[2]!.text).toBe("WARNING: odd");
});

it("takes an error inside the library to the line that called it", () => {
  const p = problemsOf(
    [`ERROR: Assertion failed ${at(203, lib)}`, `TRACE: called by 'screw_hole_d' ${at(216, lib)}`, `TRACE: called by 'screw_hole' ${at(4)}`, `TRACE: called by 'x' ${at(5)}`, `ERROR: other ${at(9, lib)}`],
    [`WARNING: w ${at(141, lib)}`],
    "1\n2\n3\n4\n5",
  );
  expect(p.map((x) => x.line)).toEqual([4, undefined, 4, 5, undefined, undefined]);
  expect(p[0]!.text).toBe(`ERROR: Assertion failed ${at(203, lib)}`);
});

it("keeps to the last line with code when OpenSCAD counts past the end", () => {
  expect(problemsOf([`ERROR: Unterminated comment ${at(9)}`], [], "a\nb\n\n")[0]!.line).toBe(2);
  expect(problemsOf([`ERROR: x ${at(3)}`], [], "")[0]!.line).toBe(1);
});

it("counts an imported mesh as the one line the editor shows", () => {
  const code = `a\n${MESH_BEGIN}\nm1\nm2\n${MESH_END}\nb\nc`;
  const lines = editorLines(code);
  expect([1, 2, 4, 5, 6, 7].map(lines)).toEqual([1, 2, 2, 2, 3, 4]);
  expect(editorLines("a\nb")(2)).toBe(2);
});
