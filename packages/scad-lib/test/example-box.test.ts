import { defaultProfile, MATERIALS, toProfileScad } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { render } from "./render.js";

const example = fs.readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../templates/sliding-lid-box.scad"),
  "utf8",
);
// Everything except the final placement, so the test can assemble box and lid itself.
const modules = example.slice(0, example.indexOf('if (part != "lid")'));
const assembled = (op: string) => `${modules}
${op}() {
  box();
  translate([wall - groove_depth + clearance, wall - groove_depth + clearance, groove_z]) lid();
}`;

describe("sliding lid box example", () => {
  it("renders box and lid without warnings", async () => {
    const r = await render(example);
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.bbox!.size[0]).toBeCloseTo(80, 4);
  });

  for (const material of MATERIALS) {
    for (const fit of ["loose", "slide", "press"]) {
      it(`lid does not collide with the box (${material}, ${fit})`, async () => {
        const r = await render(assembled("intersection"), {
          profile: toProfileScad(defaultProfile(material)),
          defines: ["-D", `lid_fit="${fit}"`],
        });
        // Empty intersection: OpenSCAD reports an empty top-level object.
        expect(r.ok).toBe(false);
        expect(r.log.join("\n")).toMatch(/empty/i);
      });
    }
  }

  it("the collision check would catch an overlap", async () => {
    const r = await render(assembled("intersection"), { defines: ["-D", "clearance=-0.1"] });
    expect(r.ok).toBe(true);
  });

  it("follows the profile: looser fit means a narrower lid", async () => {
    const lidWidth = async (fit: string) =>
      (await render(example, { defines: ["-D", 'part="lid"', "-D", `lid_fit="${fit}"`] })).bbox!.size[1];
    const [loose, slide] = [await lidWidth("loose"), await lidWidth("slide")];
    // width shrinks by 2 × per-side difference = printed loose − printed slide
    expect(slide - loose).toBeCloseTo(0.5 - 0.3, 4);
  });
});
