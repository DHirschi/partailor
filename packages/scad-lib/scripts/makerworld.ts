/**
 * Every template as one self-contained .scad file (for MakerWorld's Parametric Model Maker and other online
 * customizers) plus an STL with its default values:
 *
 *   npm run makerworld -w packages/scad-lib [-- <template> …]  →  packages/scad-lib/dist/makerworld/<template>.{scad,stl}
 */
import { makerworldScad } from "@partailor/core";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createOpenSCAD } from "openscad-wasm-prebuilt";

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f: string) => fs.readFileSync(path.join(dir, f), "utf8");
const out = path.join(dir, "dist", "makerworld");
fs.mkdirSync(out, { recursive: true });
const only = process.argv.slice(2);

async function renderStl(code: string): Promise<Uint8Array> {
  const log: string[] = [];
  const openscad = await createOpenSCAD({ noInitialRun: true, print: (s: string) => log.push(s), printErr: (s: string) => log.push(s) });
  const inst = openscad.getInstance();
  inst.FS.writeFile("/part.scad", code);
  let rc: number;
  try {
    rc = inst.callMain(["/part.scad", "--backend=manifold", "--export-format=binstl", "-o", "/out.stl"]);
  } catch (e) {
    rc = (e as { status?: number }).status ?? -1;
  }
  if (rc !== 0) throw new Error(log.join("\n"));
  return inst.FS.readFile("/out.stl", { encoding: "binary" }) as Uint8Array;
}

const lib = read("partailor.scad");
for (const file of fs.readdirSync(path.join(dir, "templates")).filter((f) => f.endsWith(".scad")).sort()) {
  const name = file.replace(/\.scad$/, "");
  if (only.length && !only.includes(name)) continue;
  const code = makerworldScad(read(`templates/${file}`), lib);
  fs.writeFileSync(path.join(out, `${name}.scad`), code);
  fs.writeFileSync(path.join(out, `${name}.stl`), await renderStl(code));
  console.log(`${name}: scad + stl`);
}
