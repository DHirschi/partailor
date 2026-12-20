import { describe, expect, it } from "vitest";
import { makerworldScad, parseCustomizer } from "../src/index.js";

const LIB = "// lib\ninclude <partailor_profile.scad>\nfunction p2f_gap(f, m) = p2f_printed_slide;\nmodule fit_hole(d) { cylinder(d = d + p2f_gap(), h = 1); }\n";

const PART = `// A part
include <partailor.scad>
// @print layer=0.2

/* [Size] */
// Width
width = 20; // [5:1:50]
gap = p2f_gap("slide", "printed");
/* Multi-line
   note */
height = 5; // [1:10]

/* [Hidden] */
r = width / 2;
difference() { cube(width); fit_hole(4); }
// @i18n de
// Width => Breite
`;

describe("makerworldScad", () => {
  const code = makerworldScad(PART, LIB, { material: "PETG" });

  it("inlines the library without includes and drops Partailor-only comments", () => {
    expect(code).not.toMatch(/^\s*(include|use)\s*</m);
    expect(code).not.toMatch(/^\/\/ ?@/m);
    expect(code).not.toContain("Breite");
    expect(code).toContain("module fit_hole");
  });

  it("keeps the part's parameters first and adds the Fit group with strings only", () => {
    const params = parseCustomizer(code);
    expect(params.map((p) => [p.name, p.group])).toEqual([
      ["width", "Size"],
      ["height", "Size"],
      ["fit_code", "Fit"],
      ["print_material", "Fit"],
      ["fit_adjust", "Fit"],
    ]);
    expect(code).toContain('print_material = "PETG"; // [PLA, PETG, ABS/ASA, TPU]');
    expect(params.some((p) => /-\d/.test(JSON.stringify(p)))).toBe(false);
  });

  it("puts statements that use the library behind it, in order", () => {
    const lib = code.indexOf("module fit_hole");
    expect(code.indexOf("gap = p2f_gap")).toBeGreaterThan(lib);
    expect(code.indexOf("r = width / 2")).toBeGreaterThan(code.indexOf("gap = p2f_gap"));
    expect(code.indexOf("   note */")).toBeLessThan(code.indexOf("height = 5"));
    expect(code.match(/\[Hidden\]/g)).toHaveLength(1);
  });

  it("picks starting values by material and shifts them by the fit choice", () => {
    expect(code).toMatch(/p2f_start = print_material == "PETG" \? \[0\.6, 0\.4, 0\.1, 0\.55, 0\.3, 0\.1, 0\.6, 0\.4, 0\.1, 0\.2\] :/);
    expect(code).toContain('p2f_fit_offset = fit_adjust == "tighter" ? -0.1 : fit_adjust == "looser" ? 0.1 : 0;');
    expect(code).toContain("p2f_printed_slide = p2f_start[1];");
    expect(code).toContain("p2f_thread_press = p2f_start[8];");
    expect(code.trimEnd().endsWith("p2f_code_status();")).toBe(true);
  });

  it("passes code without the library through with only the header", () => {
    const plain = makerworldScad("w = 3; // [1:5]\ncube(w);\n// @i18n de\n// w => b\n", LIB);
    expect(plain).not.toContain("p2f_");
    expect(plain).toMatch(/^\/\/ Made with Partailor/);
    expect(plain).toContain("cube(w);");
  });

  it("works for parts without a Hidden group and for the old library name", () => {
    const old = makerworldScad('include <print2fit.scad>\nw = 3; // [1:5]\nfit_hole(w);\n', LIB);
    expect(parseCustomizer(old).map((p) => p.name)).toEqual(["w", "fit_code", "print_material", "fit_adjust"]);
    expect(old.indexOf("fit_hole(w);")).toBeGreaterThan(old.indexOf("module fit_hole"));
  });

  it("keeps a fit_code parameter the part already has", () => {
    const own = makerworldScad('include <partailor.scad>\nfit_code = "PF1"; // 40\ncube(1);\n', LIB);
    expect(parseCustomizer(own).filter((p) => p.name === "fit_code")).toHaveLength(1);
  });

  it("refuses parts that already use one of its parameter names", () => {
    expect(() => makerworldScad('include <partailor.scad>\nfit_adjust = 1; // [0:2]\n', LIB)).toThrow("makerworld_param:fit_adjust");
  });
});
