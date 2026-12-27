/** The FreeCAD add-on (freecad/) has the library's tables and rules in Python: they must give the same sizes. */
import { calibrationState, defaultProfile, encodeFitCode, FITS, MATERIALS } from "@partailor/core";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LIB, render } from "./render.js";

const ADDON = path.resolve(import.meta.dirname, "../../../freecad");
const python = <T>(code: string): T =>
  JSON.parse(execFileSync("python3", ["-B", "-c", `import json, sys\nsys.path.insert(0, ${JSON.stringify(path.join(ADDON, "freecad/partailor"))})\nimport fits\n${code}`], { encoding: "utf8" })) as T;
const table = (name: string) => {
  const body = new RegExp(`${name} = (\\[.*?\\]);`, "s").exec(LIB)![1]!;
  return JSON.parse(body.replace(/,\s*\]$/, "]")) as (string | number)[][];
};
const profile = { ...defaultProfile("PETG"), printed: { loose: 0.52, slide: 0.31, press: -0.07 }, external: { loose: 0.61, slide: 0.27, press: 0.04 }, holeComp: 0.13 };
const code = encodeFitCode(profile);

describe("FreeCAD add-on", () => {
  it("has the same screws and bought parts", () => {
    const t = python<Record<string, (string | number)[][]>>("print(json.dumps({'metric': fits.METRIC, 'wood': fits.WOOD, 'stock': fits.STOCK}))");
    expect(t.metric).toEqual(table("P2F_METRIC").map((r) => r.slice(0, 4)));
    expect(t.wood).toEqual(table("P2F_WOOD"));
    expect(t.stock).toEqual(table("P2F_STOCK"));
  });

  it("reads the app's fit codes and refuses broken ones", () => {
    const codes = MATERIALS.map((m) => encodeFitCode(defaultProfile(m)));
    const read = python<{ material: string; calibrated: boolean; code: string }[]>(`print(json.dumps([fits.decode(c) for c in ${JSON.stringify(codes)}]))`);
    expect(read.map((r) => [r.material, r.code, r.calibrated])).toEqual(MATERIALS.map((m, i) => [m, codes[i], calibrationState(defaultProfile(m)) === "full"]));
    const swapped = code.slice(0, -1) + (code.endsWith("0") ? "1" : "0");
    const others = [` ${code.toLowerCase().replaceAll("-", " ")}\n`, code.replaceAll("0", "O").replaceAll("1", "l"), swapped, code.slice(0, -1), "", "hällo", code.replace("PF1", "PF2")];
    expect(python(`print(json.dumps([(fits.decode(c) or {}).get('code') for c in ${JSON.stringify(others)}]))`)).toEqual([code, code, null, null, null, null, null]);
  });

  it("gives the sizes of partailor.scad", async () => {
    const mates = ["external", "printed"];
    const screws = [...table("P2F_METRIC").flatMap((r) => ["through", "insert", "tap"].map((k) => [r[0], k])), ...table("P2F_WOOD").flatMap((r) => ["through", "tap"].map((k) => [r[0], k]))];
    const calls = [
      ...FITS.flatMap((f) => mates.flatMap((m) => [`fit_hole_d(8, "${f}", "${m}")`, `fit_peg_d(8, "${f}", "${m}")`, `fit_pocket_size([8, 8], "${f}", "${m}")[0]`])),
      ...screws.map(([s, k]) => `screw_hole_d("${s}", "${k}")`),
    ];
    const r = await render(`include <partailor.scad>\nfit_code = "${code}";\n${calls.map((c) => `echo(${c});`).join("\n")}\ncube(1);`);
    expect(r.errors).toEqual([]);
    const ours = python<number[]>(`v = fits.decode("${code}")["values"]
out = [fits.fit_size(v, 8, f, m, peg) for f in fits.FITS for m in ${JSON.stringify(mates)} for peg in (False, True, False)]
out += [fits.screw_hole(s, k) + v["HoleComp"] for s, k in ${JSON.stringify(screws)}]
print(json.dumps(out))`);
    const theirs = r.echoes.map(Number).filter((n) => !Number.isNaN(n));
    expect(ours).toHaveLength(calls.length);
    expect(theirs).toHaveLength(calls.length);
    ours.forEach((n, i) => expect(n, calls[i]).toBeCloseTo(theirs[i]!, 3));
  });

  it("reads its own formulas back, and no others", () => {
    const got = python<unknown[][]>(`out = []
for peg in (False, True):
  for mate in fits.MATES:
    for fit in fits.FITS:
      for radius in (False, True):
        out.append([fits.parse_formula(fits.fit_formula("Partailor", 10.5, fit, mate, peg, radius), "Partailor"), dict(nominal=10.5, peg=peg, mate=mate, fit=fit, radius=radius)])
for text in ("", "8 mm", "Sheet.A1 + 2 mm", "8 mm + Other.ExternalSlide", "8 mm + Partailor.PrintedSlide", "3.4 mm + Partailor.HoleComp", "(8 mm + Partailor.ExternalSlide"):
  out.append([fits.parse_formula(text, "Partailor"), None])
print(json.dumps(out))`);
    for (const [read, want] of got) expect(read).toEqual(want);
  });

  it("is translated completely", () => {
    const ts = fs.readFileSync(path.join(ADDON, "freecad/partailor/resources/translations/Partailor_de.ts"), "utf8");
    expect(ts).not.toMatch(/type="(unfinished|vanished)"|<translation ?\/>/);
    const known = [...ts.matchAll(/<source>(.*?)<\/source>/gs)].map((m) => m[1]!.replaceAll("&apos;", "'").replaceAll("&amp;", "&"));
    for (const f of ["dialogs", "commands", "document", "init_gui"]) {
      const src = fs.readFileSync(path.join(ADDON, `freecad/partailor/${f}.py`), "utf8");
      for (const m of src.matchAll(/(?:translate|QT_TRANSLATE_NOOP)\(\s*"\w+",\s*((?:"[^"]*"\s*)+)/g)) {
        const text = [...m[1]!.matchAll(/"([^"]*)"/g)].map((x) => x[1]).join("");
        expect(known, `${f}.py: ${text}`).toContain(text);
      }
    }
  });
});
