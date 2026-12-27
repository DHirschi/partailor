/**
 * Reads the shapes of a 3MF file for "Adapt an STL": geometry only, no colours or print settings. Slicers store more
 * than the core format: Bambu Studio and OrcaSlicer keep the meshes in files of their own, and all of them list helper
 * volumes (modifiers, support blockers, negative parts) that are not part of the shape; those are left out.
 */
import { strFromU8, unzipSync } from "fflate";
import type { TriangleSoup } from "./mesh.js";
import { MAX_STL_TRIANGLES } from "./stlpart.js";

export interface Model3mf {
  name: string;
  mesh: TriangleSoup;
  /** Width, depth and height (mm). */
  size: [number, number, number];
  /** Helper volumes left out, negative parts among them. */
  skipped: number;
  /** Too many triangles to adapt: no mesh and no size, only for telling the user. */
  tooBig?: true;
}

const UNIT: Record<string, number> = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 };
/** Unpacked, all model files together: more would fill a phone's memory. */
const MAX_UNPACKED = 120_000_000;
/** Of all objects together: a small file can place the same shape again and again. */
const MAX_TRIANGLES = 3_000_000;
const MAX_DEPTH = 16;

/** Row-major 3×4: x' = x·m0 + y·m3 + z·m6 + m9, as 3MF writes it. */
type Transform = readonly number[];
const IDENTITY: Transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
/** First a, then b. */
const then = (a: Transform, b: Transform): Transform =>
  [0, 1, 2, 3].flatMap((r) => [0, 1, 2].map((c) => a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]! + (r === 3 ? b[9 + c]! : 0)));

const unescape = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (m, hex: string, dec: string, name: string) => {
    if (name) return { lt: "<", gt: ">", quot: '"', apos: "'", amp: "&" }[name.toLowerCase()]!;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : m;
  });
/** Built once per name: there are hundreds of thousands of tags. */
const patterns = new Map<string, RegExp>();
const attribute = (tag: string, name: string): string | undefined => {
  let re = patterns.get(name);
  if (!re) patterns.set(name, (re = new RegExp(`(?:^|\\s)(?:[\\w-]+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)));
  const m = re.exec(tag);
  return m ? unescape(m[1] ?? m[2]!) : undefined;
};
const transformOf = (tag: string): Transform => {
  const t = attribute(tag, "transform")?.trim().split(/\s+/).map(Number);
  return t?.length === 12 && t.every(Number.isFinite) ? t : IDENTITY;
};
const path = (p: string) => p.replace(/^\/+/, "").toLowerCase();

interface Shape {
  name?: string;
  type: string;
  body: string;
}

/**
 * The objects a 3MF's build places, each once, in the order they are placed. One with too many triangles is only
 * marked, unless there is no other. Throws "invalid", "empty" or "too_big".
 */
export function read3mf(data: Uint8Array): Model3mf[] {
  let files: Record<string, Uint8Array>;
  let unpacked = 0;
  try {
    files = unzipSync(data, {
      filter: (f) => {
        if (!/\.model$|^_rels\/\.rels$|^metadata\/(model_settings|slic3r_pe_model)\.config$/i.test(f.name.replace(/^\/+/, ""))) return false;
        if ((unpacked += f.originalSize) > MAX_UNPACKED) throw new Error("too_big");
        return true;
      },
    });
  } catch (e) {
    throw (e as Error).message === "too_big" ? e : new Error("invalid");
  }
  const text = new Map(Object.entries(files).map(([name, bytes]) => [path(name), strFromU8(bytes)]));
  const target = [...(text.get("_rels/.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)].find((m) => /3dmodel$/.test(attribute(m[0], "Type") ?? ""));
  const root = [path(target ? (attribute(target[0], "Target") ?? "") : ""), "3d/3dmodel.model", ...text.keys()].find((f) => f.endsWith(".model") && text.has(f));
  if (!root) throw new Error("invalid");

  const shapes = new Map<string, Map<string, Shape>>();
  const shapesOf = (file: string) => {
    let found = shapes.get(file);
    if (!found) {
      found = new Map();
      for (const m of (text.get(file) ?? "").matchAll(/<(?:\w+:)?object\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?object>/g)) {
        const id = attribute(m[1]!, "id");
        const name = attribute(m[1]!, "name");
        if (id) found.set(id, { type: attribute(m[1]!, "type") ?? "model", body: m[2]!, ...(name ? { name } : {}) });
      }
      shapes.set(file, found);
    }
    return found;
  };

  const settings = slicerSettings(text);
  const scale = UNIT[attribute(/<(?:\w+:)?model\b[^>]*>/.exec(text.get(root)!)?.[0] ?? "", "unit") ?? "millimeter"] ?? 1;
  let triangles = 0;

  /** Adds an object's triangles to `out`; returns how many helper volumes it left out. */
  function collect(file: string, id: string, at: Transform, out: number[], settingsId: string, depth = 0): number {
    const shape = shapesOf(file).get(id);
    if (!shape || depth > MAX_DEPTH) return 0;
    if (shape.type === "support" || shape.type === "solidsupport") return 0;
    let skipped = 0;
    const points: number[] = [];
    for (const m of shape.body.matchAll(/<(?:\w+:)?vertex\b([^>]*)>/g)) {
      const [x, y, z] = ["x", "y", "z"].map((k) => Number(attribute(m[1]!, k) ?? NaN)) as [number, number, number];
      for (let k = 0; k < 3; k++) points.push((x * at[k]! + y * at[3 + k]! + z * at[6 + k]! + at[9 + k]!) * scale);
    }
    if (points.length) {
      const helpers = settings.ranges.get(settingsId) ?? [];
      skipped += helpers.length;
      // A mirrored object is turned inside out: its triangles run the other way round.
      const det = at[0]! * (at[4]! * at[8]! - at[5]! * at[7]!) - at[1]! * (at[3]! * at[8]! - at[5]! * at[6]!) + at[2]! * (at[3]! * at[7]! - at[4]! * at[6]!);
      const order = det < 0 ? ["v1", "v3", "v2"] : ["v1", "v2", "v3"];
      let i = 0;
      for (const m of shape.body.matchAll(/<(?:\w+:)?triangle\b([^>]*)>/g)) {
        const n = i++;
        if (helpers.some(([a, b]) => n >= a && n <= b)) continue;
        if (++triangles > MAX_TRIANGLES || out.length >= MAX_STL_TRIANGLES * 9) throw new Error("too_big");
        for (const v of order) {
          const k = Number(attribute(m[1]!, v)) * 3;
          if (!(k >= 0 && k < points.length)) throw new Error("invalid");
          out.push(points[k]!, points[k + 1]!, points[k + 2]!);
        }
      }
    }
    for (const m of shape.body.matchAll(/<(?:\w+:)?component\b([^>]*)>/g)) {
      const child = attribute(m[1]!, "objectid");
      if (!child) continue;
      if (settings.helpers.get(settingsId)?.has(child)) {
        skipped++;
        continue;
      }
      const other = attribute(m[1]!, "path");
      skipped += collect(other ? path(other) : file, child, then(transformOf(m[1]!), at), out, settingsId, depth + 1);
    }
    return skipped;
  }

  const out: Model3mf[] = [];
  const seen = new Set<string>();
  const build = /<(?:\w+:)?build\b[^>]*>([\s\S]*?)<\/(?:\w+:)?build>/.exec(text.get(root)!)?.[1] ?? "";
  for (const m of build.matchAll(/<(?:\w+:)?item\b([^>]*)>/g)) {
    const id = attribute(m[1]!, "objectid");
    const file = path(attribute(m[1]!, "path") ?? root);
    if (!id || seen.has(`${file}#${id}`)) continue;
    seen.add(`${file}#${id}`);
    const corners: number[] = [];
    const name = (settings.names.get(id) ?? shapesOf(file).get(id)?.name ?? "").trim().replace(/\.(stl|3mf|obj|stp|step)$/i, "");
    let skipped: number;
    try {
      skipped = collect(file, id, transformOf(m[1]!), corners, id);
    } catch (e) {
      if ((e as Error).message !== "too_big" || triangles > MAX_TRIANGLES) throw e;
      out.push({ name, mesh: { positions: new Float32Array(0) }, size: [0, 0, 0], skipped: 0, tooBig: true });
      continue;
    }
    if (!corners.length) continue;
    if (!corners.every(Number.isFinite)) throw new Error("invalid");
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    corners.forEach((v, i) => {
      min[i % 3] = Math.min(min[i % 3]!, v);
      max[i % 3] = Math.max(max[i % 3]!, v);
    });
    out.push({
      name,
      // From its own corner: far out on the plate a 32-bit number is too coarse for small holes.
      mesh: { positions: Float32Array.from(corners, (v, i) => v - min[i % 3]!) },
      size: [max[0]! - min[0]!, max[1]! - min[1]!, max[2]! - min[2]!],
      skipped,
    });
  }
  if (!out.length) throw new Error("empty");
  if (out.every((m) => m.tooBig)) throw new Error("too_big");
  return out;
}

/** Names and helper volumes from the slicers' own files, by object id. */
function slicerSettings(text: Map<string, string>) {
  const names = new Map<string, string>();
  /** Bambu Studio, OrcaSlicer: components that are not part of the shape. */
  const helpers = new Map<string, Set<string>>();
  /** PrusaSlicer: all volumes are one mesh, told apart by the numbers of their triangles. */
  const ranges = new Map<string, [number, number][]>();
  const meta = (s: string, key: string) => {
    const tag = [...s.matchAll(/<metadata\b([^>]*)>/g)].find((m) => attribute(m[1]!, "key") === key);
    return tag && attribute(tag[1]!, "value");
  };
  for (const file of ["metadata/model_settings.config", "metadata/slic3r_pe_model.config"]) {
    for (const m of (text.get(file) ?? "").matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
      const id = attribute(m[1]!, "id");
      if (!id) continue;
      const body = m[2]!;
      const name = meta(body.split(/<(?:part|volume)\b/)[0]!, "name");
      if (name) names.set(id, name);
      for (const p of body.matchAll(/<part\b([^>]*)>/g)) {
        const part = attribute(p[1]!, "id");
        if (part && (attribute(p[1]!, "subtype") ?? "normal_part") !== "normal_part") helpers.set(id, (helpers.get(id) ?? new Set()).add(part));
      }
      for (const v of body.matchAll(/<volume\b([^>]*)>([\s\S]*?)<\/volume>/g)) {
        const type = meta(v[2]!, "volume_type") ?? (meta(v[2]!, "modifier") === "1" ? "ParameterModifier" : "ModelPart");
        const range: [number, number] = [Number(attribute(v[1]!, "firstid")), Number(attribute(v[1]!, "lastid"))];
        if (type !== "ModelPart" && range.every(Number.isFinite)) ranges.set(id, [...(ranges.get(id) ?? []), range]);
      }
    }
  }
  return { names, helpers, ranges };
}
