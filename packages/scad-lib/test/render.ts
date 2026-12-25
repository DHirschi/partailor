/** Test helper: renders OpenSCAD code with partailor.scad in Node via WASM. */
import { boundingBox, type BoundingBox, floatingBodies, type FloatingBody, LEGACY_LIBRARY, indexMesh, parseStl, splitBodies } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createOpenSCAD } from "openscad-wasm-prebuilt";

const libDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const LIB = fs.readFileSync(path.join(libDir, "partailor.scad"), "utf8");
export const DEFAULT_PROFILE = fs.readFileSync(path.join(libDir, "partailor_profile.scad"), "utf8");
export const CALIBRATION = fs.readFileSync(path.join(libDir, "calibration.scad"), "utf8");

export interface Rendered {
  ok: boolean;
  bbox?: BoundingBox;
  /** Triangles, 9 numbers each. */
  positions?: Float32Array;
  /** Separate bodies, as the 3MF export splits them. */
  bodies?: number;
  /** Pieces that would print in mid-air. */
  floating?: FloatingBody[];
  echoes: string[];
  warnings: string[];
  errors: string[];
  log: string[];
}

export async function render(code: string, opts: { profile?: string; defines?: string[] } = {}): Promise<Rendered> {
  const log: string[] = [];
  const openscad = await createOpenSCAD({ noInitialRun: true, print: (s) => log.push(s), printErr: (s) => log.push(s) });
  const inst = openscad.getInstance();
  inst.FS.mkdir("/libraries");
  inst.FS.writeFile("/libraries/partailor.scad", LIB);
  inst.FS.writeFile("/libraries/partailor_profile.scad", opts.profile ?? DEFAULT_PROFILE);
  inst.FS.writeFile("/libraries/calibration.scad", CALIBRATION);
  for (const [name, content] of Object.entries(LEGACY_LIBRARY)) inst.FS.writeFile(`/libraries/${name}`, content);
  inst.FS.writeFile("/in.scad", code);
  let rc: number;
  try {
    rc = inst.callMain(["/in.scad", "--backend=manifold", "--export-format=binstl", ...(opts.defines ?? []), "-o", "/out.stl"]);
  } catch (e) {
    rc = (e as { status?: number }).status ?? -1;
  }
  const echoes = log.filter((l) => l.startsWith("ECHO:")).map((l) => l.slice(5).trim());
  const warnings = log.filter((l) => l.startsWith("WARNING"));
  const errors = log.filter((l) => /^(ERROR|TRACE)/.test(l));
  let bbox: BoundingBox | undefined;
  let positions: Float32Array | undefined;
  let bodies: number | undefined;
  let floating: FloatingBody[] | undefined;
  if (rc === 0) {
    try {
      const soup = parseStl(inst.FS.readFile("/out.stl", { encoding: "binary" }));
      positions = soup.positions;
      bbox = boundingBox(positions);
      bodies = splitBodies(indexMesh(soup)).length;
      floating = floatingBodies(soup);
    } catch {
      /* no output */
    }
  }
  return { ok: rc === 0 && !!bbox, ...(bbox ? { bbox } : {}), ...(positions ? { positions } : {}), ...(bodies ? { bodies } : {}), ...(floating ? { floating } : {}), echoes, warnings, errors, log };
}

/** Evaluates expressions via echo() and returns their values as numbers/strings. */
export async function evaluate(exprs: string[], profile?: string): Promise<unknown[]> {
  const code = `include <partailor.scad>\n${exprs.map((e, i) => `echo(p2f_test_${i} = ${e});`).join("\n")}\ncube(1);`;
  const r = await render(code, profile ? { profile } : {});
  if (r.errors.length) throw new Error(r.errors.join("\n"));
  return exprs.map((_, i) => {
    const line = r.echoes.find((e) => e.startsWith(`p2f_test_${i} =`));
    if (!line) throw new Error(`no echo for ${exprs[i]}`);
    const raw = line.slice(line.indexOf("=") + 1).trim();
    return raw.startsWith('"') ? JSON.parse(raw) : raw === "true" || raw === "false" ? raw === "true" : Number(raw);
  });
}
