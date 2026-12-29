import { defaultProfile, overhangs, thinWalls, parseCustomizer, parseFileNameParams, parsePrintSettings, parseTranslations, toProfileScad } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { render } from "./render.js";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../templates");
const templates = fs.readdirSync(dir).filter((f) => f.endsWith(".scad"));
const BODIES: Record<string, number> = { "sliding-lid-box.scad": 2, "leg-cap.scad": 4, "cable-grommet.scad": 2, "hinge.scad": 2,
  "screw-jar.scad": 2, "press-lid-box.scad": 2, "snap-lid-box.scad": 2, "cable-channel.scad": 2, "key-tag.scad": 3,
};
const tpu = toProfileScad(defaultProfile("TPU"));

describe("templates", () => {
  it("are all there", () => {
    expect(templates.sort()).toEqual([
      "battery-holder.scad",
      "bearing-mount.scad",
      "cable-channel.scad",
      "cable-clip.scad",
      "cable-grommet.scad",
      "device-holder.scad",
      "drawer-divider.scad",
      "handle.scad",
      "hinge.scad",
      "hose-adapter.scad",
      "key-tag.scad",
      "leg-cap.scad",
      "magnet-holder.scad",
      "pipe-clamp.scad",
      "pipe-connector.scad",
      "press-lid-box.scad",
      "rod-holder.scad",
      "rotary-knob.scad",
      "screw-jar.scad",
      "shelf-bracket.scad",
      "shelf-pin.scad",
      "sliding-lid-box.scad",
      "snap-lid-box.scad",
      "spacer.scad",
      "tool-holder.scad",
      "wall-hook.scad",
    ]);
  });

  it("stay in one sound piece with unusual sizes", async () => {
    const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
    const rack = await render(read("tool-holder.scad"), { defines: ["-D", "tool_d=40"] });
    expect(rack.bodies).toBe(1);
    // An M6 hole (6.75 mm with this profile) needs more than the default 7 mm sleeve.
    const spacer = await render(read("spacer.scad"), { defines: ["-D", 'screw="M6"', "-D", "count=1"] });
    expect(spacer.bbox!.size[0]).toBeGreaterThan(9);
    // Wider than set, so the head of the screw stays inside.
    const clip = await render(read("cable-clip.scad"), { defines: ["-D", "width=5"] });
    expect(clip.bbox!.size[2]).toBeGreaterThan(7);
  }, 30_000);

  it("have a smooth thread that the checks in the 3D view find nothing on", async () => {
    const jar = fs.readFileSync(path.join(dir, "screw-jar.scad"), "utf8");
    // Deeper than a third of the pitch, the flanks really are steeper than 45°. Less than 5 mm² is not reported.
    for (const defines of [[], ["pitch=2.5", "depth=0.7", "inner_d=20", "thread_h=5"], ["pitch=6.5", "depth=2", "inner_d=110", "thread_h=11"]]) {
      const r = await render(jar, { defines: defines.flatMap((d) => ["-D", d]) });
      expect(r.bodies).toBe(2);
      expect(overhangs(r.positions!).area).toBeLessThan(5);
      expect(thinWalls(r.positions!).area).toBeLessThan(0.5);
    }
  }, 60_000);

  it("have a key tag whose ring and pin press together and rest on the rim at the back", async () => {
    const tag = fs.readFileSync(path.join(dir, "key-tag.scad"), "utf8");
    const profile = { ...defaultProfile("PLA") };
    const gap = profile.printed.press;
    const part = (name: string, ...more: string[]) =>
      render(tag, { profile: toProfileScad(profile), defines: [`part="${name}"`, "size=45", "thickness=5", ...more].flatMap((d) => ["-D", d]) });
    const [body, ring, pin] = await Promise.all([part("body"), part("ring"), part("pin")]);
    for (const r of [body, ring, pin]) expect(r.bodies).toBe(1);
    // Ring and pin end flush with the front of the P: thinner by the 1 mm rim.
    expect([body, ring, pin].map((r) => r.bbox!.size[2])).toEqual([5, 4, 4].map((v) => expect.closeTo(v, 3)));
    // The logo's proportions: 11.2 and 8 of 26 units, minus the pin's half of the clearance.
    expect(ring.bbox!.size[0]).toBeCloseTo((45 * 11.2) / 26 - gap / 2, 1);
    expect(pin.bbox!.size[0]).toBeCloseTo((45 * 8) / 26 - gap / 2, 1);
    // Every distance from the middle of the hole to a wall inside the P, below (rim) and above it.
    const centre = [(45 * 12.5) / 26, (45 * 16.5) / 26];
    const inner = (from: number, to: number) => {
      let least = Infinity;
      const p = body.positions!;
      for (let i = 0; i < p.length; i += 3) {
        if (p[i + 2]! >= from && p[i + 2]! <= to) least = Math.min(least, Math.hypot(p[i]! - centre[0]!, p[i + 1]! - centre[1]!));
      }
      return least;
    };
    expect(inner(4.9, 5.1)).toBeGreaterThan(ring.bbox!.size[0] / 2);
    expect(inner(-0.1, 0.1)).toBeLessThan(pin.bbox!.size[0] / 2 - 0.8);
    // The hole for the key ring lies above the P, so the whole part is taller than the P itself.
    expect(body.bbox!.size[1]).toBeGreaterThan(45 + 5);
  }, 60_000);

  for (const file of templates) {
    const code = fs.readFileSync(path.join(dir, file), "utf8");

    it(`${file} renders cleanly, flat on the bed, with sliders`, async () => {
      const r = await render(code);
      expect(r.errors).toEqual([]);
      expect(r.warnings).toEqual([]);
      expect(r.bbox!.min[2]).toBeCloseTo(0, 3);
      // pieces side by side become separate 3MF objects; everything else stays one
      expect(r.bodies).toBe(BODIES[file] ?? 1);
      expect(r.floating).toEqual([]);
      expect(parseCustomizer(code).length).toBeGreaterThan(3);
    });

    it(`${file} has an English label for every parameter`, () => {
      const tr = parseTranslations(code, "en");
      const missing = parseCustomizer(code).map((p) => p.name).filter((n) => !tr[n]);
      expect(missing).toEqual([]);
    });

    it(`${file} has a German translation for every shown text`, () => {
      const tr = parseTranslations(code, "de");
      const missing = new Set<string>();
      for (const p of parseCustomizer(code)) {
        for (const text of [p.name, p.group, p.description, p.measure, ...(p.type === "enum" ? p.options.map((o) => o.label) : [])]) {
          if (text && !(text in tr) && !/^M\d/.test(text) && !/^[\d.\s×()]+(mm)?$/.test(text)) missing.add(text);
        }
      }
      expect([...missing]).toEqual([]);
    });

    it(`${file} names real parameters in @show and @filename`, () => {
      const params = parseCustomizer(code);
      const byName = new Map(params.map((p) => [p.name, p]));
      const problems: string[] = [];
      for (const p of params.filter((x) => x.showIf)) {
        const expr = p.showIf!.replace(/"[^"]*"/g, "");
        for (const id of expr.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []) {
          if (!["true", "false"].includes(id) && !byName.has(id)) problems.push(`${p.name}: unknown ${id}`);
        }
        for (const [, id, value] of p.showIf!.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\s*[!=]=\s*"([^"]*)"/g)) {
          const q = byName.get(id!);
          if (q?.type === "enum" && !q.options.some((o) => o.value === value)) problems.push(`${p.name}: ${id} has no option ${value}`);
        }
      }
      const wanted = parseFileNameParams(code);
      if (wanted.length === 0) problems.push("no @filename");
      for (const entry of wanted) if (!byName.has(entry.split(":")[0]!)) problems.push(`@filename: unknown ${entry}`);
      expect(problems).toEqual([]);
    });

    // Every slider, alone at its smallest and largest value: no piece may end up printed in mid-air
    // (e.g. a groove deeper than the wall leaves the rim above it loose).
    it(`${file} keeps every piece on the bed at each slider's limits`, async () => {
      const problems: string[] = [];
      for (const p of parseCustomizer(code)) {
        if (p.type !== "number" || p.min === undefined || p.max === undefined) continue;
        for (const v of [p.min, p.max]) {
          const r = await render(code, { defines: ["-D", `${p.name}=${v}`] });
          if (r.errors.length) problems.push(`${p.name}=${v}: ${r.errors[0]}`);
          else if (r.floating?.length) problems.push(`${p.name}=${v}: ${r.floating.length} piece(s) float ${r.floating.map((f) => f.above.toFixed(1)).join(", ")} mm above the bed`);
        }
      }
      expect(problems).toEqual([]);
    }, 120_000);

    it(`${file} renders with every dropdown option and another profile`, async () => {
      for (const p of parseCustomizer(code)) {
        if (p.type !== "enum" || typeof p.default !== "string") continue;
        for (const o of p.options) {
          const r = await render(code, { profile: tpu, defines: ["-D", `${p.name}="${o.value}"`] });
          expect(r.errors, `${p.name}=${o.value}`).toEqual([]);
        }
      }
    });
  }

  it("carry print settings, except the plain example box", () => {
    for (const file of templates.filter((f) => f !== "sliding-lid-box.scad")) {
      expect(parsePrintSettings(fs.readFileSync(path.join(dir, file), "utf8")).found, file).toBe(true);
    }
  });
});
