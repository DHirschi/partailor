/**
 * Templates with parts that go together: assembled in the test, the parts must not overlap,
 * for every material profile. Each check also proves it would catch an overlap.
 */
import { defaultProfile, MATERIALS, toProfileScad } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { render } from "./render.js";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../templates");
/** The template without its final placement, so the test can put the parts together itself. */
const modules = (file: string, placementStart: string) => {
  const code = fs.readFileSync(path.join(dir, file), "utf8");
  const end = code.indexOf(placementStart);
  if (end < 0) throw new Error(`${placementStart} not found in ${file}`);
  return code.slice(0, end);
};

async function overlaps(code: string, opts: { material?: (typeof MATERIALS)[number]; defines?: string[] } = {}) {
  const r = await render(code, { profile: toProfileScad(defaultProfile(opts.material ?? "PLA")), defines: opts.defines ?? [] });
  // An empty intersection is reported as an empty top-level object and no output.
  if (!r.ok) {
    expect(r.log.join("\n")).toMatch(/empty/i);
    return false;
  }
  return true;
}

describe("hinge", () => {
  const mods = modules("hinge.scad", "leaf(0);");
  // The second leaf mirrored onto the same pin axis is the hinge opened flat (180°), as printed
  // side by side; folding turns it up around the pin axis.
  const assembled = (angle: number) => `${mods}
intersection() {
  leaf(0);
  translate([0, 0, kz]) rotate([angle - 180, 0, 0]) translate([0, 0, -kz]) mirror([0, 1, 0]) leaf(1);
}`;

  for (const material of MATERIALS) {
    it(`leaves turn without touching (${material})`, async () => {
      for (const angle of [180, 135, 90]) expect(await overlaps(assembled(angle), { material }), `${angle}°`).toBe(false);
    });
  }

  it("the check would catch knuckles without a gap", async () => {
    expect(await overlaps(assembled(180), { defines: ["-D", "gap=-0.2"] })).toBe(true);
  });
});

describe("cable grommet", () => {
  const mods = modules("cable-grommet.scad", "sleeve();");
  // the cap turned over and pushed into the sleeve until its top rests on the collar
  const assembled = `${mods}
intersection() {
  sleeve();
  translate([0, 0, -cap_h]) cap();
}`;

  for (const material of MATERIALS) {
    for (const fit of ["loose", "slide", "press"]) {
      it(`cap plugs in without overlap (${material}, ${fit})`, async () => {
        expect(await overlaps(assembled, { material, defines: ["-D", `cap_fit="${fit}"`] })).toBe(false);
      });
    }
  }

  it("the check would catch a plug that is too thick", async () => {
    expect(await overlaps(assembled, { defines: ["-D", "plug_d=inner_d+0.2"] })).toBe(true);
  });
});

describe("drawer divider", () => {
  const mods = modules("drawer-divider.scad", "divider();");
  // Two dividers standing in the drawer, crossing at their middle slots: one with slots from the
  // top (along x), one with slots from the bottom (along y).
  const crossing = () => `${mods}
s = length / 2;
intersection() {
  rotate([90, 0, 0]) divider("top");
  translate([s - thickness / 2, -thickness / 2 - s, 0]) rotate([0, 0, 90]) rotate([90, 0, 0]) divider("bottom");
}`;

  it("two dividers cross without touching", async () => {
    // 1 slot each, in the middle
    expect(await overlaps(crossing(), { defines: ["-D", "slots=1"] })).toBe(false);
  });

  it("the check would catch slots that are too narrow", async () => {
    expect(await overlaps(crossing(), { defines: ["-D", "slots=1", "-D", "slot_w=1"] })).toBe(true);
  });
});

describe("pipe connector", () => {
  const mods = modules("pipe-connector.scad", "connector();");
  // real pipes of the measured diameter, pushed into every socket as far as they go
  const withPipes = (d = "pipe_d") => `${mods}
intersection() {
  connector();
  for (a = dirs) rotate([0, 0, a]) translate([start + 0.01, 0, cz]) rotate([0, 90, 0]) cylinder(d = ${d}, h = socket + 5, $fn = 96);
}`;

  // A press fit may grip with a little interference by design (TPU starts at −0.2 mm), so only the
  // fits with play are checked for contact.
  for (const shape of ["straight", "elbow", "tee", "cross"]) {
    for (const material of MATERIALS) {
      it(`pipes slide into every socket (${shape}, ${material})`, async () => {
        for (const fit of ["loose", "slide"]) {
          const defines = ["-D", `shape="${shape}"`, "-D", `pipe_fit="${fit}"`];
          expect(await overlaps(withPipes(), { material, defines }), fit).toBe(false);
        }
      });
    }
  }

  it("the check would catch a pipe that is too thick", async () => {
    expect(await overlaps(withPipes("pipe_d + 1"), { defines: ["-D", 'pipe_fit="slide"'] })).toBe(true);
  });
});

describe("screw jar", () => {
  const mods = modules("screw-jar.scad", "jar();");
  // lid() is modelled screwed on, so the parts only need to be put together
  const assembled = `${mods}
intersection() {
  jar();
  lid();
}`;

  for (const material of MATERIALS) {
    for (const fit of ["slide", "loose"]) {
      it(`lid screws on without overlap (${material}, ${fit})`, async () => {
        expect(await overlaps(assembled, { material, defines: ["-D", `thread_fit="${fit}"`] })).toBe(false);
      });
    }
  }

  it("the check would catch a thread without clearance", async () => {
    expect(await overlaps(assembled, { defines: ["-D", "c=-0.1"] })).toBe(true);
  });
});

describe("press-lid box", () => {
  const mods = modules("press-lid-box.scad", "box();");
  const assembled = `${mods}
intersection() {
  box();
  lid();
}`;

  for (const material of MATERIALS) {
    for (const shape of ["rect", "round"]) {
      it(`lid plugs in without overlap (${material}, ${shape})`, async () => {
        // TPU's press fit has no clearance at all: the rim touches the wall on purpose
        for (const fit of material === "TPU" ? ["loose", "slide"] : ["loose", "slide", "press"]) {
          expect(await overlaps(assembled, { material, defines: ["-D", `shape="${shape}"`, "-D", `lid_fit="${fit}"`] }), fit).toBe(false);
        }
      });
    }
  }

  it("the check would catch a rim that is too wide", async () => {
    expect(await overlaps(assembled, { defines: ["-D", "gap=-0.1"] })).toBe(true);
  });
});

describe("snap-lid box", () => {
  const mods = modules("snap-lid-box.scad", "box();");
  const assembled = `${mods}
intersection() {
  box();
  lid();
}`;

  for (const material of MATERIALS) {
    for (const removable of [true, false]) {
      it(`hooks sit in their windows without overlap (${material}, ${removable ? "removable" : "fixed"})`, async () => {
        expect(await overlaps(assembled, { material, defines: ["-D", `removable=${removable}`, "-D", "hooks=2"] })).toBe(false);
      });
    }
  }

  it("the check would catch a window that is too low", async () => {
    expect(await overlaps(assembled.replace("box();\n  lid();", "translate([0, 0, -1]) box();\n  lid();"))).toBe(true);
  });
});

describe("cable channel", () => {
  const mods = modules("cable-channel.scad", "channel();");
  const assembled = `${mods}
intersection() {
  channel();
  lid();
}`;

  for (const material of MATERIALS) {
    it(`lid snaps on without overlap (${material})`, async () => {
      for (const fit of ["loose", "slide", "press"]) {
        expect(await overlaps(assembled, { material, defines: ["-D", `lid_fit="${fit}"`, "-D", "length=40"] }), fit).toBe(false);
      }
    });
  }

  it("the check would catch a catch that sits in the ridge", async () => {
    expect(await overlaps(assembled, { defines: ["-D", "length=40", "-D", "zk=zr"] })).toBe(true);
  });
});
