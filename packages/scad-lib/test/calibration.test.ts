import { describe, expect, it } from "vitest";
import { CALIBRATION, render } from "./render.js";

describe("calibration piece", () => {
  it("renders the printed test (plate + peg) without warnings", async () => {
    const r = await render(CALIBRATION);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    // plate is 5 mm thick, the peg 14 mm tall
    expect(r.bbox!.size[2]).toBeCloseTo(14, 4);
  });

  it("renders the external test as a plate only", async () => {
    const r = await render(CALIBRATION, { defines: ["-D", 'kind="external"', "-D", "nominal=5"] });
    expect(r.errors).toEqual([]);
    expect(r.bbox!.size[2]).toBeCloseTo(5, 4);
  });

  it("adds the Partailor mark as a strip in front of the plate, one body with it", async () => {
    const plain = await render(CALIBRATION, { defines: ["-D", 'kind="external"', "-D", "brand=false"] });
    const marked = await render(CALIBRATION, { defines: ["-D", 'kind="external"'] });
    expect(marked.errors).toEqual([]);
    expect(marked.warnings).toEqual([]);
    expect(marked.bodies).toBe(1);
    expect(marked.bbox!.size[1] - plain.bbox!.size[1]).toBeCloseTo(11, 4);
    expect(marked.bbox!.size[0]).toBeCloseTo(plain.bbox!.size[0], 4);
  });

  it("follows the clearance list and column count", async () => {
    const r = await render(CALIBRATION, { defines: ["-D", "clearances=[0, 0.1, 0.2]", "-D", "columns=3"] });
    const full = await render(CALIBRATION);
    expect(r.errors).toEqual([]);
    expect(r.bbox!.size[1]).toBeLessThan(full.bbox!.size[1]); // one row instead of two
  });

  for (const i of [0, 5, 11]) {
    it(`hole ${i + 1} has exactly its nominal + clearance diameter`, async () => {
      const probe = (d: string) => `use <calibration.scad>
        c = cell_center(${i});
        intersection() { plate(); translate([c[0], c[1], 1]) cylinder(d = ${d}, h = 3, $fn = 720); }`;
      const target = `nominal + clearances[${i}]`;
      // A disc slightly smaller than the hole fits inside it completely …
      const inside = await render(`nominal = 8; clearances = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7];\n${probe(`${target} - 0.002`)}`);
      expect(inside.ok, inside.log.join("\n")).toBe(false);
      // … one slightly larger touches the plate.
      const outside = await render(`nominal = 8; clearances = [0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7];\n${probe(`${target} + 0.06`)}`);
      expect(outside.ok).toBe(true);
    });
  }

  it("renders the thread test as a bolt and eight numbered nuts", async () => {
    const r = await render(CALIBRATION, { defines: ["-D", 'kind="thread"', "-D", "nominal=16"] });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bodies).toBe(9);
    expect(r.floating).toEqual([]);
    expect(r.bbox!.min[2]).toBeCloseTo(0, 4);
  });

  // A nut screwed onto the bolt, two turns up so its thread lines up with the bolt's.
  const modules = CALIBRATION.slice(0, CALIBRATION.indexOf('if (kind == "thread") thread_test();'));
  const screwed = (i: number) =>
    `${modules}\nintersection() { bolt(); translate([0, 0, 2 * pitch]) nut(${i}); }`;
  const defines = (clearances: string) => ["-D", 'kind="thread"', "-D", "nominal=16", "-D", `clearances=${clearances}`];

  it("nuts with clearance turn on the bolt without touching it", async () => {
    for (const i of [1, 4, 7]) {
      const r = await render(screwed(i), { defines: defines("[0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.8]") });
      expect(r.ok, `nut ${i + 1}`).toBe(false);
      expect(r.log.join("\n")).toMatch(/empty/i);
    }
  });

  it("the check would catch a nut that is too tight", async () => {
    expect((await render(screwed(0), { defines: defines("[-0.3]") })).ok).toBe(true);
  });
});
