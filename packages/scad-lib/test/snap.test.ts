import { defaultProfile, toProfileScad } from "@partailor/core";
import { describe, expect, it } from "vitest";
import { evaluate, render } from "./render.js";

const profile = (m: "PLA" | "PETG" | "TPU") => toProfileScad(defaultProfile(m));

describe("snap hooks", () => {
  it("are longer for stiff materials", async () => {
    const [pla] = await evaluate(["snap_hook_length(1.6, 0.8)"], profile("PLA"));
    const [petg] = await evaluate(["snap_hook_length(1.6, 0.8)"], profile("PETG"));
    const [tpu] = await evaluate(["snap_hook_length(1.6, 0.8)"], profile("TPU"));
    expect(pla).toBeCloseTo(Math.sqrt(96), 4);
    expect(petg as number).toBeLessThan(pla as number);
    expect(tpu as number).toBeLessThan(petg as number);
  });

  it("fall back to PLA for profiles without a material", async () => {
    const old = profile("PETG").replace(/^p2f_material.*$/m, "");
    const [l] = await evaluate(["snap_hook_length(1.6, 0.8)"], old);
    expect(l).toBeCloseTo(Math.sqrt(96), 4);
  });

  it("refuse a beam that would break", async () => {
    const r = await render("include <partailor.scad>\nsnap_hook(8, length = 5);");
    expect(r.log.join("\n")).toContain("snap hook too short for PLA");
  });

  it("render with their window as one clean piece", async () => {
    const r = await render(`include <partailor.scad>
      l = snap_hook_length();
      snap_hook(8);
      difference() { translate([1.6 + 0.15, -10, 0]) cube([2, 20, 20]); translate([1.6 + 0.15, 0, l]) snap_window(8); }`);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });
});
