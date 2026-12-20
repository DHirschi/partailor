import { decodeFitCode, defaultProfile, encodeFitCode } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { evaluate, render } from "./render.js";

const CUSTOM = `
p2f_profile_name = "Test PETG";
p2f_calibrated = true;
p2f_printed_loose = 0.7;
p2f_printed_slide = 0.4;
p2f_printed_press = -0.1;
p2f_external_loose = 0.6;
p2f_external_slide = 0.35;
p2f_external_press = 0.0;
p2f_hole_comp = 0.2;
`;

describe("old library name", () => {
  it("still renders parts that include print2fit.scad", async () => {
    const r = await render('include <print2fit.scad>\ndifference() { cube([20, 20, 6]); fit_hole(8, 6); }');
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

describe("clearances", () => {
  it("reads the default profile", async () => {
    const v = await evaluate([
      'p2f_gap("slide", "printed")',
      'p2f_gap("loose")',
      'p2f_side("slide", "printed")',
      'fit_hole_d(8, "slide")',
      'fit_hole_d(8, "slide", "printed")',
      'fit_peg_d(8, "slide")',
      "p2f_calibrated",
    ]);
    expect(v).toEqual([0.3, 0.5, 0.15, 8.25, 8.15, 7.85, false]);
  });

  it("printed hole and peg add up to the printed clearance", async () => {
    const [hole, peg, gap] = await evaluate(['fit_hole_d(10, "press", "printed")', 'fit_peg_d(10, "press")', 'p2f_gap("press", "printed")']);
    expect((hole as number) - (peg as number)).toBeCloseTo(gap as number, 9);
  });

  it("uses a generated profile when present", async () => {
    const v = await evaluate(['p2f_gap("slide", "printed")', 'fit_hole_d(8, "press")', 'screw_hole_d("M3", "insert")', "p2f_profile_name"], CUSTOM);
    expect(v).toEqual([0.4, 8, 4.2, "Test PETG"]);
  });

  it("rejects unknown fits, mates and screws with a clear message", async () => {
    for (const [expr, msg] of [
      ['p2f_gap("tight")', 'unknown fit "tight"'],
      ['p2f_gap("slide", "metal")', 'unknown mate "metal"'],
      ['screw_hole_d("M7")', 'unknown screw size "M7"'],
      ['screw_hole_d("wood4", "insert")', "wood screws have no inserts"],
    ]) {
      const r = await render(`include <partailor.scad>\necho(${expr});\ncube(1);`);
      expect(r.log.join("\n"), expr).toContain(msg);
    }
  });
});

describe("screw table", () => {
  it("adds hole compensation to nominal sizes", async () => {
    const v = await evaluate(['screw_hole_d("M3")', 'screw_hole_d("M3", "insert")', 'screw_hole_d("M3", "tap")', 'screw_hole_d("wood4")', 'screw_hole_d("wood4", "tap")']);
    expect(v).toEqual([3.55, 4.15, 2.75, 4.65, 3.15]);
  });
});

describe("geometry", () => {
  it("hole cutters cover the full circle (polygon flats are not undersize)", async () => {
    // A true-ish circle of the target diameter minus the cutter must leave nothing.
    const r = await render(`include <partailor.scad>
      difference() { cylinder(d = fit_hole_d(6, "slide") - 0.001, h = 1, $fn = 720); fit_hole(6, 1, "slide"); }`);
    expect(r.ok).toBe(false);
    expect(r.log.join("\n")).toMatch(/empty/i);
  });

  it("pegs and cutters have the expected extents", async () => {
    const peg = await render(`include <partailor.scad>\nfit_peg(10, 5, "slide");`);
    expect(peg.bbox!.size[2]).toBeCloseTo(5, 6);
    expect(peg.bbox!.size[0]).toBeLessThanOrEqual(9.85 + 1e-6);

    const hole = await render(`include <partailor.scad>\nfit_hole(10, 5);`);
    expect(hole.bbox!.min[2]).toBeCloseTo(-0.01, 6);
    expect(hole.bbox!.max[2]).toBeCloseTo(5.01, 6);

    const pocket = await render(`include <partailor.scad>\nfit_pocket([20, 10, 3], "slide");`);
    expect(pocket.bbox!.size[0]).toBeCloseTo(20.25, 4);
    expect(pocket.bbox!.size[1]).toBeCloseTo(10.25, 4);
    expect(pocket.bbox!.size[2]).toBeCloseTo(3.02, 4);
  });

  it("nut traps fit the nut across flats plus slide clearance", async () => {
    const r = await render(`include <partailor.scad>\nnut_trap("M3");`);
    // $fn = 6 cylinder: vertices on ±x, flats on ±y.
    expect(r.bbox!.size[1]).toBeCloseTo(5.5 + 0.25, 4);
    expect(r.bbox!.size[2]).toBeCloseTo(2.4 + 0.3 + 0.02, 4);
  });

  it("screw holes with heads stay within h", async () => {
    for (const head of ["none", "socket", "countersunk"]) {
      const r = await render(`include <partailor.scad>\nscrew_hole("M3", h = 10, head = "${head}");`);
      expect(r.errors, head).toEqual([]);
      expect(r.bbox!.max[2], head).toBeLessThanOrEqual(10 + 1.01);
    }
  });

  it("renders a typical part without warnings", async () => {
    const r = await render(`include <partailor.scad>
      difference() {
        cube([40, 20, 10]);
        translate([10, 10, 0]) fit_hole(8, 10, "slide");
        translate([30, 10, 0]) screw_hole("M3", 10, type = "through", head = "socket");
        translate([30, 10, 0]) nut_trap("M3");
        translate([2, 2, 8]) fit_pocket([5, 5, 3], "loose");
      }
      p2f_info();`);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.echoes[0]).toContain("[uncalibrated]");
    expect(r.bbox!.size).toEqual([40, 20, 10]);
  });
});

describe("fit code", () => {
  const profile = { ...defaultProfile("TPU"), printed: { loose: 0.7, slide: 0.45, press: 0.02 }, thread: { loose: 0.8, slide: 0.5, press: 0.2 }, holeComp: 0.31 };
  const code = encodeFitCode(profile);

  it("decodes in OpenSCAD exactly like in the app", async () => {
    const d = decodeFitCode(code)!;
    const typo = code.replace(/.$/, (c) => (c === "0" ? "1" : "0"));
    const got = await evaluate([`p2f_decode("${code}")[0]`, ...[...Array(10).keys()].map((i) => `p2f_decode("${code}")[1][${i}]`), `p2f_decode("${code}")[2]`, `is_undef(p2f_decode("${typo}"))`]);
    expect(got).toEqual([d.material, d.printed.loose, d.printed.slide, d.printed.press, d.external.loose, d.external.slide, d.external.press, d.thread.loose, d.thread.slide, d.thread.press, d.holeComp, d.calibrated, true]);
  });

  it("overrides the profile, also for threads, screw holes and snap hooks, without warnings", async () => {
    const probe = 'echo(g = p2f_gap("slide", "printed"), t = p2f_thread_gap("press"), h = screw_hole_d("M3", "through"), m = p2f_print_material());\ncube(1);';
    const plain = await render(`include <partailor.scad>\n${probe}\n`);
    const coded = await render(`include <partailor.scad>\np2f_code = "${code}";\n${probe}\n`);
    const field = await render(`include <partailor.scad>\nfit_code = "${code}";\n${probe}\n`);
    expect(plain.echoes.join()).toContain('g = 0.3, t = 0.05, h = 3.55, m = "PLA"');
    for (const r of [coded, field]) {
      expect(r.echoes.join()).toContain('g = 0.45, t = 0.2, h = 3.71, m = "TPU"');
      expect(r.warnings, r.log.join("\n")).toEqual([]);
    }
    expect(plain.warnings, plain.log.join("\n")).toEqual([]);
  });
});
