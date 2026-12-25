import { parseFitEchoes, probeCode, TRACE_DEFINES } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { render } from "./render.js";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../templates");
const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");

describe("fit trace and test pieces", () => {
  it("stays silent without the trace", async () => {
    const r = await render(read("pipe-clamp.scad"));
    expect(parseFitEchoes(r.echoes)).toEqual([]);
  });

  it("reports the fits a template uses", async () => {
    const r = await render(read("pipe-clamp.scad"), { defines: TRACE_DEFINES });
    expect(parseFitEchoes(r.echoes)).toEqual([{ kind: "round", size: [20], fit: "slide", mate: "external" }]);
    const g = await render(read("cable-grommet.scad"), { defines: TRACE_DEFINES });
    expect(parseFitEchoes(g.echoes).map((f) => f.mate)).toContain("printed");
    const fitsOf = async (file: string, defines: string[] = []) =>
      parseFitEchoes((await render(read(file), { defines: [...TRACE_DEFINES, ...defines] })).echoes).map((f) => `${f.kind} ${f.size.join("x")}`);
    expect(await fitsOf("device-holder.scad")).toEqual(["pocket 60x22"]);
    expect(await fitsOf("leg-cap.scad", ["-D", 'shape="rect"'])).toEqual(["pocket 25x25"]);
    expect(await fitsOf("shelf-pin.scad")).toEqual(["peg 5"]);
  });

  it("reports gaps, for each template with a fit but no hole or pocket", async () => {
    const gaps = async (file: string, defines: string[] = []) =>
      parseFitEchoes((await render(read(file), { defines: [...TRACE_DEFINES, ...defines] })).echoes).filter((f) => f.kind === "gap").map((f) => `${f.fit} ${f.mate}`);
    const all = await Promise.all(["cable-channel", "drawer-divider", "press-lid-box", "sliding-lid-box", "snap-lid-box", "screw-jar", "rotary-knob"].map((f) => gaps(`${f}.scad`)));
    expect(all).toEqual([["slide printed"], ["slide external", "slide printed"], ["press printed"], ["slide printed"], ["slide printed"], ["slide thread"], []]);
    expect(await gaps("press-lid-box.scad", ["-D", 'lid_fit="loose"'])).toEqual(["loose printed"]);
  });

  it("reports nothing for the library's own allowances, such as room for a screw head", async () => {
    const r = await render('include <partailor.scad>\ndifference() { cube(20); screw_hole("M3", 21, head = "socket"); nut_trap("M4"); snap_window(8); }', { defines: TRACE_DEFINES });
    expect(r.errors).toEqual([]);
    expect(parseFitEchoes(r.echoes)).toEqual([]);
  });

  it.each([
    { kind: "gap" as const, size: [], fit: "slide" as const, mate: "printed" as const },
    { kind: "gap" as const, size: [], fit: "slide" as const, mate: "thread" as const },
    { kind: "round" as const, size: [20], fit: "slide" as const, mate: "external" as const },
    { kind: "round" as const, size: [8], fit: "press" as const, mate: "printed" as const },
    { kind: "pocket" as const, size: [30, 12], fit: "slide" as const, mate: "external" as const },
    { kind: "peg" as const, size: [5], fit: "slide" as const, mate: "external" as const },
  ])("renders a clean test piece for $kind $mate", async (u) => {
    const r = await render(probeCode(u));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.floating).toEqual([]);
    expect(r.bbox!.min[2]).toBeCloseTo(0, 3);
    expect(r.bbox!.max[2]).toBeLessThanOrEqual(12.01);
  });
});
