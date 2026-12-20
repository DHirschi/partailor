#!/usr/bin/env node
/**
 * Builds the standalone OpenSCAD library package: the MIT-licensed library files, README, LICENSE and the
 * calibration plates as STL (fits, thread, heat-set inserts, screws), ready to share on Printables or MakerWorld.
 *
 *   npm run release -w packages/scad-lib   →  packages/scad-lib/dist/partailor-openscad-<version>.zip
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { strToU8, zipSync } from "fflate";
import { createOpenSCAD } from "openscad-wasm-prebuilt";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const FILES = ["partailor.scad", "partailor_profile.scad", "calibration.scad", "print2fit.scad", "README.md", "LICENSE"];
const PLATES = [
  { name: "partailor-calibration-printed-8mm.stl", defines: ["-D", 'kind="printed"', "-D", "nominal=8"] },
  { name: "partailor-calibration-external-8mm.stl", defines: ["-D", 'kind="external"', "-D", "nominal=8"] },
  { name: "partailor-calibration-thread-16mm.stl", defines: ["-D", 'kind="thread"', "-D", "nominal=16"] },
  // Hole plates: rows from the back, table diameters as in SCREW_HOLES (packages/core/src/profile.ts).
  // Inserts: plate 1.5 mm thicker than the longest insert (INSERT_LENGTH in packages/core/src/calibration.ts).
  { name: "partailor-calibration-inserts-M3.stl", defines: holes([4.0], 7.2) },
  { name: "partailor-calibration-inserts-M2-M2.5-M3-M4-M5.stl", defines: holes([3.2, 3.6, 4.0, 5.6, 6.4], 11) },
  // Screws, rows: M3 tapped, M3 through, M4 tapped, M4 through.
  { name: "partailor-calibration-screws-M3-M4.stl", defines: holes([2.6, 3.4, 3.4, 4.5], 8) },
  // Wood screws, rows: 3.5 tapped, 3.5 through, 4 tapped, 4 through.
  { name: "partailor-calibration-screws-wood-3.5-4.stl", defines: holes([2.625, 4.0, 3.0, 4.5], 8) },
];

function holes(rows, thickness) {
  return ["-D", 'kind="holes"', "-D", `hole_rows=[${rows.join(", ")}]`, "-D", `plate_thickness=${thickness}`];
}

async function renderStl(defines) {
  const log = [];
  const openscad = await createOpenSCAD({ noInitialRun: true, print: (s) => log.push(s), printErr: (s) => log.push(s) });
  const inst = openscad.getInstance();
  inst.FS.writeFile("/calibration.scad", read("calibration.scad"));
  let rc;
  try {
    rc = inst.callMain(["/calibration.scad", "--backend=manifold", "--export-format=binstl", ...defines, "-o", "/out.stl"]);
  } catch (e) {
    rc = e?.status ?? -1;
  }
  if (rc !== 0) throw new Error(`calibration.scad failed (${defines.join(" ")}):\n${log.join("\n")}`);
  return inst.FS.readFile("/out.stl", { encoding: "binary" });
}

// The library's version: the date of the build, like the app's add-on (YYYY.M.D).
const now = new Date();
const version = process.env.PARTAILOR_SCAD_VERSION ?? `${now.getUTCFullYear()}.${now.getUTCMonth() + 1}.${now.getUTCDate()}`;
const root = `partailor-openscad-${version}`;
const entries = {};
for (const f of FILES) entries[`${root}/${f}`] = strToU8(read(f));
for (const plate of PLATES) entries[`${root}/stl/${plate.name}`] = await renderStl(plate.defines);

fs.mkdirSync(path.join(dir, "dist"), { recursive: true });
const out = path.join(dir, "dist", `${root}.zip`);
fs.writeFileSync(out, zipSync(entries, { level: 9 }));
console.log(`${path.relative(process.cwd(), out)}: ${Object.keys(entries).length} files, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
