import { defaultProfile, encodeFitCode, makerworldScad, parseCustomizer, type FitProfile } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LIB, render } from "./render.js";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../templates");
const templates = fs.readdirSync(dir).filter((f) => f.endsWith(".scad")).sort();

describe("self-contained templates for online customizers", () => {
  for (const file of templates) {
    it(`${file} renders without any include, the same as with the default profile`, async () => {
      const src = fs.readFileSync(path.join(dir, file), "utf8");
      const code = makerworldScad(src, LIB);
      expect(code).not.toMatch(/^\s*(include|use)\s*</m);
      expect(code).not.toMatch(/^\/\/ ?@/m);
      const params = parseCustomizer(code);
      const names = params.map((p) => p.name);
      for (const p of parseCustomizer(src)) expect(names).toContain(p.name);
      expect(params.find((p) => p.name === "fit_adjust")?.group).toBe("Fit");
      const [a, b] = await Promise.all([render(src), render(code)]);
      expect(b.errors, b.log.join("\n")).toEqual([]);
      expect(b.warnings, b.log.join("\n")).toEqual(a.warnings);
      for (const i of [0, 1, 2] as const) expect(b.bbox!.size[i]).toBeCloseTo(a.bbox!.size[i], 3);
    });
  }

  it("follows the material and fit choice", async () => {
    const code = `${makerworldScad(fs.readFileSync(path.join(dir, "spacer.scad"), "utf8"), LIB)}\necho(slide = p2f_gap("slide", "external"), strain = p2f_snap_strain());\n`;
    const start = await render(code);
    const looser = await render(code, { defines: ["-D", 'fit_adjust="looser"'] });
    const petg = await render(code, { defines: ["-D", 'print_material="PETG"', "-D", 'fit_adjust="tighter"'] });
    const tpu = await render(code, { defines: ["-D", 'print_material="TPU"'] });
    expect(start.echoes.join()).toContain("slide = 0.25, strain = 0.02");
    expect(looser.echoes.join()).toContain("slide = 0.35,");
    expect(petg.echoes.join()).toContain("slide = 0.2,");
    expect(tpu.echoes.join()).toContain("strain = 0.1");
  });

  it("uses a pasted fit code, shifted by the fit choice, and falls back on a typo", async () => {
    const mine: FitProfile = { ...defaultProfile("PETG"), external: { loose: 0.45, slide: 0.21, press: 0.03 }, calibratedAt: { printed: "2026-12-01", external: "2026-12-01" } };
    const fitCode = encodeFitCode(mine);
    const code = `${makerworldScad(fs.readFileSync(path.join(dir, "spacer.scad"), "utf8"), LIB)}\necho(slide = p2f_gap("slide", "external"), strain = p2f_snap_strain());\n`;
    const used = await render(code, { defines: ["-D", `fit_code="${fitCode.toLowerCase()}"`] });
    expect(used.echoes.join()).toContain("slide = 0.21, strain = 0.03");
    expect(used.echoes.join()).toContain(`using fit code ${fitCode.toLowerCase()}`);
    const looser = await render(code, { defines: ["-D", `fit_code="${fitCode}"`, "-D", 'fit_adjust="looser"'] });
    expect(looser.echoes.join()).toContain("slide = 0.31,");
    const typo = fitCode.slice(0, -1) + (fitCode.endsWith("0") ? "1" : "0");
    const bad = await render(code, { defines: ["-D", `fit_code="${typo}"`] });
    expect(bad.echoes.join()).toContain("slide = 0.25, strain = 0.02");
    expect(bad.echoes.join()).toContain("is not valid");
  });
});
