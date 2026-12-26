import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defaultProfile, fitCard, FITS, MATERIALS, STEP } from "../src/index.js";

const skill = fs.readFileSync(path.join(import.meta.dirname, "../../../skills/partailor-fit/SKILL.md"), "utf8");
const i18n = fs.readFileSync(path.join(import.meta.dirname, "../../../apps/web/src/i18n.ts"), "utf8");

describe("the partailor-fit skill", () => {
  it("has the library's starting values", () => {
    for (const m of MATERIALS) {
      const p = defaultProfile(m);
      const list = (t: Record<string, number>) => FITS.map((f) => t[f]!.toFixed(2)).join(" / ");
      expect(skill).toContain(`| ${m} | ${list(p.printed)} | ${list(p.external)} | +${p.holeComp.toFixed(2)} |`);
    }
    expect(skill).toContain(`by ${STEP[1]} mm, clearly off: by ${STEP[2]} mm`);
  });

  it("knows the fit card and the names in the app", () => {
    expect(skill).toContain(`\`${fitCard(defaultProfile("PLA")).split("\n")[0]}\``);
    for (const label of ["Use in other programs", "Copy for AI", "Rate a part from another program"]) {
      expect(skill.replace(/\s+/g, " ")).toContain(label);
      expect(i18n).toContain(`"${label}"`);
    }
  });

  it("has a name and a description short enough for agents", () => {
    expect(skill).toMatch(/^---\nname: partailor-fit\ndescription: .{50,1024}\nlicense: MIT\n---\n/);
  });
});
