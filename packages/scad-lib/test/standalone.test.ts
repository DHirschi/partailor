import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CALIBRATION_STEPS, HOLE_OFFSETS } from "@partailor/core";
import { describe, expect, it } from "vitest";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");

describe("standalone library", () => {
  it("marks every library file as MIT", () => {
    for (const f of ["partailor.scad", "partailor_profile.scad", "calibration.scad", "print2fit.scad"]) {
      expect(read(f).split("\n")[0], f).toBe("// SPDX-License-Identifier: MIT");
    }
    expect(read("LICENSE")).toMatch(/^MIT License/);
  });

  it("prints the same calibration steps without the app as the app evaluates", () => {
    const src = read("calibration.scad");
    const list = (s: string) => s.split(",").map(Number);
    const m = src.match(
      /kind == "external"\s*\?\s*\[([^\]]+)\]\s*:\s*kind == "holes"\s*\?\s*\[([^\]]+)\]\s*:\s*kind == "thread"\s*\?\s*\[([^\]]+)\]\s*:\s*\[([^\]]+)\]/,
    );
    expect(m).not.toBeNull();
    expect(list(m![1]!)).toEqual([...CALIBRATION_STEPS.external]);
    expect(list(m![2]!)).toEqual([...HOLE_OFFSETS]);
    expect(list(m![3]!)).toEqual([...CALIBRATION_STEPS.thread]);
    expect(list(m![4]!)).toEqual([...CALIBRATION_STEPS.printed]);
  });
});
