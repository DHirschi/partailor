import { parseCustomizer, STOCK } from "@partailor/core";
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { evaluate, LIB, render } from "./render.js";

const template = (f: string) => fs.readFileSync(new URL(`../templates/${f}.scad`, import.meta.url), "utf8");
const options = (f: string, name: string) => {
  const p = parseCustomizer(template(f)).find((x) => x.name === name);
  return p?.type === "enum" ? p.options.map((o) => String(o.value)) : [];
};

describe("stock parts", () => {
  it("match between partailor.scad and the app", () => {
    const rows = [...LIB.matchAll(/\["([^"]+)",\s*"(bearing|magnet|cell)",\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)\]/g)].map(([, name, kind, d, h, bore]) => ({ name, kind, d: Number(d), h: Number(h), bore: Number(bore) }));
    expect(rows.length).toBeGreaterThan(40);
    expect(rows).toEqual(STOCK);
    expect(new Set(rows.map((r) => r.name)).size).toBe(rows.length);
  });

  it("tells the sizes of a part, also for a name given as a number", async () => {
    expect(await evaluate(['stock_d("608")', 'stock_h("608")', 'stock_bore("608")', "stock_d(608)", 'stock_d("magnet10x3")', 'stock_h("CR2032")', 'stock_d("C")'])).toEqual([22, 7, 8, 22, 10, 3.2, 26.2]);
  });

  it("cuts a pocket with the usual fit of its kind, unless told otherwise", async () => {
    const [press, slide, loose] = (await evaluate(['fit_hole_d(22, "press")', 'fit_hole_d(14.5, "slide")', 'fit_hole_d(22, "loose")'])) as number[];
    const hole = async (args: string) => (await render(`include <partailor.scad>\nintersection() { translate([-30, -30, 0]) cube([60, 60, 100]); stock_hole(${args}); }`)).bbox!.size;
    const bearing = await hole('"608"');
    expect(bearing[0]).toBeCloseTo(press!, 1);
    expect(bearing[2]).toBeCloseTo(7, 1);
    expect((await hole('"AA", h = 20'))[0]).toBeCloseTo(slide!, 1);
    expect((await hole('"AA", h = 20'))[2]).toBeCloseTo(20, 1);
    expect((await hole('"608", fit = "loose"'))[0]).toBeCloseTo(loose!, 1);
  });

  it("names an unknown part in the error", async () => {
    const r = await render('include <partailor.scad>\ndifference() { cube(30); stock_hole("609"); }');
    expect(r.errors.join()).toContain('unknown stock part "609"');
  });

  it("are what the templates offer", () => {
    const names = (kind: string) => STOCK.filter((s) => s.kind === kind).map((s) => s.name);
    expect(options("bearing-mount", "bearing")).toEqual([...names("bearing"), "custom"]);
    expect(options("magnet-holder", "magnet")).toEqual([...names("magnet"), "custom"]);
    expect(options("battery-holder", "cell")).toEqual(names("cell"));
  });
});
