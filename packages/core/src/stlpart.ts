/**
 * "Adapt an STL": an imported mesh becomes a part whose code holds the mesh as an OpenSCAD polyhedron, and
 * features tapped onto its surface (fitted holes, pockets for magnets and bearings, screw holes) are cut from it with the fit
 * library. The code is generated from a list of features kept in a `// @stl-features` comment; each feature
 * becomes a Customizer group, so it is fine-tuned with the usual sliders. The mesh sits in a marked block at
 * the end, which the code view and the AI see as a single placeholder line.
 */
import type { TriangleSoup } from "./mesh.js";
import { takePrintLine } from "./print.js";
import type { RoundHole } from "./stlhole.js";
import { STOCK, stockOptions } from "./stock.js";

export type Vec3 = [number, number, number];
export type StlFeatureKind = "hole" | "magnet" | "bearing" | "screw";
export const STL_FEATURE_KINDS: readonly StlFeatureKind[] = ["hole", "magnet", "bearing", "screw"];

/** A round hole the imported model already has, and that a feature changes. */
export interface StlHole {
  /** Middle of the end the feature is seen from. */
  pos: Vec3;
  /** Out of the hole there (unit length). */
  dir: Vec3;
  /** Its diameter and depth (mm). */
  d: number;
  depth: number;
  /** Free length above that end, and how far to cut on below the other end (mm). */
  up: number;
  down: number;
  /** False where the wall does not go all the way round: a filling would stick out, so the hole can only get wider. */
  fill: boolean;
}

export interface StlFeature {
  kind: StlFeatureKind;
  /** Number within its kind, 1-based; names the parameters (magnet2_d, …). */
  n: number;
  /** Point on the surface that was tapped. */
  pos: Vec3;
  /** Outward surface normal there (unit length); the feature cuts into the part against it. */
  dir: Vec3;
  /** Material thickness along -dir from pos, if known: through holes go this deep. */
  thickness?: number;
  /** A magnet chosen from the list of sizes. Missing in parts from before the list: their code stays the same. */
  sizes?: true;
  /** Set when it changes holes of the model instead of cutting a new one; `pos` and `dir` are then the first one's. */
  holes?: StlHole[];
  /** What its settings start with, when that was chosen beforehand (the fit check): the sliders go on from there. */
  start?: { d?: number; size?: string; fit?: string; type?: string; /** `d` is not a multiple of 0.1 mm from 1 mm on. Missing in older parts: their code stays the same. */ exact?: true };
}

export interface StlMesh {
  /** The whole marked block, from `// @mesh begin` to `// @mesh end`. */
  block: string;
  triangles: number;
  /** Edges not shared by exactly two triangles; 0 for a closed (watertight) mesh. */
  openEdges: number;
}

export interface StlPart {
  name: string;
  /** Size of the imported mesh after centring, for the slider ranges. */
  size: Vec3;
  features: StlFeature[];
  /** The `// @print` line, if the part has print settings. */
  print?: string;
  mesh: string;
}

/** Larger meshes make the part code too big to store and render comfortably. */
export const MAX_STL_TRIANGLES = 250_000;

const MESH_BEGIN = "// @mesh begin";
const MESH_END = "// @mesh end";
const MESH_PLACEHOLDER = /^\/\/ @mesh \(.*\)$/m;
const FEATURES = /^\/\/ @stl-part (\{.*\})$/m;

const round = (v: number, step = 0.001, digits = 3) => {
  const r = Math.round(v / step) * step;
  return Object.is(r, -0) ? 0 : +r.toFixed(digits);
};
const num = (v: number) => String(round(v));

/**
 * Turns a triangle soup into the mesh block: vertices merged (to 0.001 mm), the part centred on x/y and set on
 * the bed (z from 0), degenerate triangles dropped, faces wound the way OpenSCAD's polyhedron wants them.
 */
export function meshBlock(mesh: TriangleSoup): { mesh: StlMesh; size: Vec3 } {
  const p = mesh.positions;
  const count = p.length / 9;
  if (count === 0) throw new Error("empty");
  if (count > MAX_STL_TRIANGLES) throw new Error("too_big");
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const v = p[i]!;
    if (!Number.isFinite(v)) throw new Error("invalid");
    const k = i % 3;
    if (v < min[k]!) min[k] = v;
    if (v > max[k]!) max[k] = v;
  }
  const shift = [-(min[0]! + max[0]!) / 2, -(min[1]! + max[1]!) / 2, -min[2]!];
  const index = new Map<string, number>();
  const points: string[] = [];
  const faces: string[] = [];
  const edges = new Map<string, number>();
  for (let t = 0; t < count; t++) {
    const ids: number[] = [];
    for (let c = 0; c < 3; c++) {
      const o = t * 9 + c * 3;
      const key = [0, 1, 2].map((k) => num(p[o + k]! + shift[k]!)).join(",");
      let id = index.get(key);
      if (id === undefined) {
        id = points.length;
        index.set(key, id);
        points.push(`[${key}]`);
      }
      ids.push(id);
    }
    const [a, b, c] = ids as [number, number, number];
    if (a === b || b === c || a === c) continue;
    // STL triangles run counter-clockwise seen from outside; OpenSCAD wants clockwise.
    faces.push(`[${a},${c},${b}]`);
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const key = u < v ? `${u},${v}` : `${v},${u}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  if (faces.length === 0) throw new Error("empty");
  let openEdges = 0;
  for (const n of edges.values()) if (n !== 2) openEdges++;
  const block = buildBlock(points, faces);
  const size: Vec3 = [round(max[0]! - min[0]!), round(max[1]! - min[1]!), round(max[2]! - min[2]!)];
  return { mesh: { block, triangles: faces.length, openEdges }, size };
}

function buildBlock(points: string[], faces: string[]): string {
  const lines = (items: string[], per: number) => {
    const out: string[] = [];
    for (let i = 0; i < items.length; i += per) out.push("  " + items.slice(i, i + per).join(","));
    return out.join(",\n");
  };
  return [
    MESH_BEGIN,
    `// ${faces.length} triangles. The imported model, centred and set on the bed.`,
    "module stl_model() polyhedron(points = [",
    lines(points, 8),
    "], faces = [",
    lines(faces, 12),
    "], convexity = 10);",
    MESH_END,
  ].join("\n");
}

/** Row-major 3×3 rotation matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

const apply = (m: Mat3, v: readonly number[]): Vec3 => [
  m[0] * v[0]! + m[1] * v[1]! + m[2] * v[2]!,
  m[3] * v[0]! + m[4] * v[1]! + m[5] * v[2]!,
  m[6] * v[0]! + m[7] * v[1]! + m[8] * v[2]!,
];

/** A quarter turn about an axis (0 = x, 1 = y, 2 = z), counter-clockwise looking down the axis. */
export function quarterTurn(axis: 0 | 1 | 2): Mat3 {
  if (axis === 0) return [1, 0, 0, 0, 0, -1, 0, 1, 0];
  if (axis === 1) return [0, 0, 1, 0, 1, 0, -1, 0, 0];
  return [0, -1, 0, 1, 0, 0, 0, 0, 1];
}

/** The rotation that turns a face with outward normal n face-down onto the bed (n to -z). */
export function faceDown(n: readonly number[]): Mat3 {
  const len = Math.hypot(n[0]!, n[1]!, n[2]!);
  const a: Vec3 = [n[0]! / len, n[1]! / len, n[2]! / len];
  const c = -a[2]; // cos of the angle between a and -z
  if (c > 0.999999) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  if (c < -0.999999) return [1, 0, 0, 0, -1, 0, 0, 0, -1]; // half turn about x
  // Rodrigues: axis k = a × (-z), normalised.
  const k: Vec3 = [-a[1], a[0], 0];
  const s = Math.hypot(k[0], k[1]);
  const [x, y, z] = [k[0] / s, k[1] / s, k[2] / s];
  const C = 1 - c;
  return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
}

/**
 * Rotates an adapted STL: the mesh turns, is centred and set on the bed again, and the features turn with it so
 * they stay where they were on the model.
 */
export function orientStlPart(part: StlPart, m: Mat3): StlPart {
  const start = part.mesh.indexOf("points = [");
  const mid = part.mesh.indexOf("], faces = [", start);
  const end = part.mesh.indexOf("], convexity", mid);
  if (start < 0 || mid < 0 || end < 0) throw new Error("no mesh");
  const nums = part.mesh.slice(start + 10, mid).match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
  const pts: Vec3[] = [];
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < nums.length; i += 3) {
    const v = apply(m, [nums[i]!, nums[i + 1]!, nums[i + 2]!]);
    pts.push(v);
    for (let k = 0; k < 3; k++) {
      if (v[k]! < min[k]!) min[k] = v[k]!;
      if (v[k]! > max[k]!) max[k] = v[k]!;
    }
  }
  const shift = [-(min[0]! + max[0]!) / 2, -(min[1]! + max[1]!) / 2, -min[2]!];
  const points = pts.map((v) => `[${v.map((x, k) => num(x + shift[k]!)).join(",")}]`);
  const faces = part.mesh.slice(mid + 12, end).match(/\[\d+,\d+,\d+\]/g)!;
  const features = part.features.map((f) => {
    const pos = apply(m, f.pos);
    if (f.holes) {
      const holes = f.holes.map((h) => ({ ...h, pos: apply(m, h.pos).map((x, k) => round(x + shift[k]!)) as Vec3, dir: apply(m, h.dir).map((x) => round(x, 0.00001, 5)) as Vec3 }));
      return { ...f, pos: holes[0]!.pos, dir: holes[0]!.dir, holes };
    }
    return { ...f, pos: pos.map((x, k) => round(x + shift[k]!, 0.1)) as Vec3, dir: apply(m, f.dir).map((x) => round(x)) as Vec3 };
  });
  const size: Vec3 = [round(max[0]! - min[0]!), round(max[1]! - min[1]!), round(max[2]! - min[2]!)];
  return { ...part, size, features, mesh: buildBlock(points, faces) };
}

/** The mesh block's triangle count from its second line. */
function meshTriangles(block: string): number {
  return Number(/^\/\/ (\d+) triangles/m.exec(block)?.[1] ?? 0);
}

/** Replaces the mesh block with one placeholder line, for the code view and the AI. */
export function splitMesh(code: string): { code: string; mesh?: string } {
  const start = code.indexOf(MESH_BEGIN);
  const end = code.indexOf(MESH_END, start);
  if (start < 0 || end < 0) return { code };
  const mesh = code.slice(start, end + MESH_END.length);
  const placeholder = `// @mesh (imported model with ${meshTriangles(mesh)} triangles, module stl_model(); kept by Partailor)`;
  return { code: code.slice(0, start) + placeholder + code.slice(end + MESH_END.length), mesh };
}

/** Puts the mesh block back where the placeholder is (or at the end if it was removed). */
export function joinMesh(code: string, mesh: string | undefined): string {
  if (!mesh || code.includes(MESH_BEGIN)) return code;
  if (MESH_PLACEHOLDER.test(code)) return code.replace(MESH_PLACEHOLDER, () => mesh);
  return `${code.replace(/\s*$/, "")}\n\n${mesh}\n`;
}

const PREFIX: Record<StlFeatureKind, string> = { hole: "hole", magnet: "magnet", bearing: "bearing", screw: "screw" };
const TITLE: Record<StlFeatureKind, [string, string]> = { hole: ["Hole", "Loch"], magnet: ["Magnet", "Magnet"], bearing: ["Bearing", "Kugellager"], screw: ["Screw", "Schraube"] };

export const featureName = (f: Pick<StlFeature, "kind" | "n">) => `${PREFIX[f.kind]}${f.n}`;
export const featureGroup = (f: Pick<StlFeature, "kind" | "n">, lang = "en") => `${TITLE[f.kind][lang.startsWith("de") ? 1 : 0]} ${f.n}`;

/** Default depth of a through cut: the measured thickness plus a little, so it surely comes out. */
const throughDepth = (f: StlFeature) => round(Math.max(1, (f.thickness ?? 10) + 1), 0.1);

/** The entry of a list that is nearest to a size. */
const nearest = <T>(list: readonly T[], size: (x: T) => number, d: number): T => list.reduce((a, b) => (Math.abs(size(b) - d) < Math.abs(size(a) - d) ? b : a));
const METRIC = [2, 2.5, 3, 4, 5, 6, 8];

function featureParams(f: StlFeature, size: Vec3): string[] {
  const p = featureName(f);
  // A hole that is there already keeps its place and depth, and the sizes start with what is nearest to it.
  const old = f.holes?.[0]?.d;
  const start = f.start ?? {};
  const stock = (kind: "magnet" | "bearing", usual: string) => start.size ?? (old === undefined ? usual : nearest(STOCK.filter((x) => x.kind === kind), (x) => x.d, old).name);
  const span = Math.ceil(Math.max(...size) + 10);
  const pos = (axis: "x" | "y" | "z", i: number, lo: number, hi: number) => [
    `// Position ${axis.toUpperCase()} (mm)`,
    `${p}_${axis} = ${num(f.pos[i]!)}; // [${Math.floor(lo)}:0.1:${Math.ceil(hi)}]`,
  ];
  const place = f.holes ? [] : [
    ...pos("x", 0, -size[0] / 2 - 5, size[0] / 2 + 5),
    ...pos("y", 1, -size[1] / 2 - 5, size[1] / 2 + 5),
    ...pos("z", 2, -5, size[2] + 5),
  ];
  const depth = (what: string) => f.holes ? [] : [`// ${what} (mm)`, `${p}_depth = ${throughDepth(f)}; // [0.5:0.1:${span}]`];
  // Only asked for when the size is not one of the list.
  const own = f.kind === "bearing" || f.sizes ? [`// @show ${p}_size == "custom"`] : [];
  switch (f.kind) {
    case "hole":
      return [
        "// Diameter of the object that goes in (mm)",
        `${p}_d = ${num(round(start.d ?? old ?? 8, start.exact ? 0.001 : 0.1))}; // [${start.exact && start.d! < 1 ? "0.5" : "1"}:${start.exact ? "0.01" : "0.1"}:${Math.max(60, Math.ceil((old ?? 0) * 1.5), Math.ceil(start.d ?? 0))}]`,
        "// How it fits",
        `${p}_fit = "${start.fit ?? "slide"}"; // [loose:Loose, slide:Slides, press:Press fit]`,
        ...depth("Depth"),
        ...place,
      ];
    case "magnet":
      return [
        ...(f.sizes ? ["// Magnet size (diameter × height)", `${p}_size = "${stock("magnet", "magnet10x3")}"; // [${stockOptions("magnet")}, custom:Custom]`] : []),
        ...own,
        "// Magnet diameter (mm)",
        `${p}_d = 10; // [2:0.5:40]`,
        ...own,
        "// Magnet height (mm)",
        `${p}_h = 3; // [0.5:0.5:20]`,
        "// How the magnet sits in its pocket",
        `${p}_fit = "${start.fit ?? "press"}"; // [press:Press fit, slide:Slides (to glue in)]`,
        ...place,
      ];
    case "bearing":
      return [
        "// Bearing type (bore × outside × width, mm)",
        `${p}_size = "${stock("bearing", "608")}"; // [${stockOptions("bearing")}, custom:Custom]`,
        ...own,
        "// Bearing bore (mm)",
        `${p}_bore = 8; // [2:0.5:40]`,
        ...own,
        "// Bearing outside diameter (mm)",
        `${p}_d = 22; // [6:0.5:80]`,
        ...own,
        "// Bearing width (mm)",
        `${p}_h = 7; // [2:0.5:25]`,
        "// How the bearing sits in its pocket",
        `${p}_fit = "${start.fit ?? "press"}"; // [press:Press fit, slide:Slides (to glue in)]`,
        "// Hole behind the bearing, for the shaft",
        `${p}_shaft = true;`,
        `// @show ${p}_shaft`,
        ...depth("Depth of the shaft's hole"),
        ...place,
      ];
    case "screw":
      return [
        "// Screw size",
        `${p}_size = "${start.size ?? `M${old === undefined ? 3 : nearest(METRIC, (m) => m + 0.4, old)}`}"; // [M2, M2.5, M3, M4, M5, M6, M8, wood3:Wood screw 3 mm, wood3.5:Wood screw 3.5 mm, wood4:Wood screw 4 mm, wood4.5:Wood screw 4.5 mm, wood5:Wood screw 5 mm, wood6:Wood screw 6 mm]`,
        "// Kind of hole (heat-set inserts only for M sizes)",
        `${p}_type = "${start.type ?? "through"}"; // [through:Screw passes through, insert:Heat-set insert, tap:Screw cuts its thread]`,
        "// Recess for the screw head",
        `${p}_head = "none"; // [none:None, socket:Socket head, countersunk:Countersunk]`,
        ...depth("Depth of the hole"),
        ...place,
      ];
  }
}

/** What is known of the model's holes, for the code: [pos, dir, diameter, depth, up, down, fill]. */
const holeRow = (h: StlHole) => `[${[h.pos, h.dir.map((v) => round(v, 0.00001, 5))].map((v) => `[${v.join(", ")}]`).join(", ")}, ${[h.d, h.depth, h.up, h.down].map(num).join(", ")}, ${h.fill}]`;

/** Fills the model's holes, so what is cut there next can be smaller or shallower too. */
const holeFill = (f: StlFeature) => `    for (h = ${featureName(f)}_at) if (h[6]) p2f_place(h[0], h[1]) translate([0, 0, -h[3]]) p2f_cyl(h[2] + 0.02, h[3], extend = false);`;

/** Cuts into holes of the model: open upwards as far as there is room, so what goes in gets there. */
function holeCut(f: StlFeature): string {
  const p = featureName(f);
  const size = (what: "d" | "h" | "bore") => `(${p}_size == "custom" ? ${p}_${what} : stock_${what}(${p}_size))`;
  const at = `  for (h = ${p}_at) p2f_place(h[0], h[1])`;
  const below = "translate([0, 0, -h[3] - h[5]])";
  const length = "h[3] + h[5] + h[4]";
  switch (f.kind) {
    case "hole":
      return `${at} ${below} fit_hole(${p}_d, ${length}, ${p}_fit);`;
    case "magnet":
      return `${at} translate([0, 0, -${size("h")}]) fit_hole(${size("d")}, ${size("h")} + h[4], ${p}_fit);`;
    case "bearing":
      return [
        `${at} translate([0, 0, -${size("h")}]) fit_hole(${size("d")}, ${size("h")} + h[4], ${p}_fit);`,
        `  if (${p}_shaft) for (h = ${p}_at) p2f_place(h[0], h[1]) ${below} p2f_cyl((${size("bore")} + ${size("d")}) / 2, h[3] + h[5]);`,
      ].join("\n");
    case "screw":
      return [
        `${at} ${below} screw_hole(${p}_size, h[3] + h[5], ${p}_type, ${p}_head);`,
        `${at} ${below} p2f_cyl(screw_hole_d(${p}_size, ${p}_type), ${length});`,
      ].join("\n");
  }
}

function featureCut(f: StlFeature): string {
  if (f.holes) return holeCut(f);
  const p = featureName(f);
  const size = (what: "d" | "h" | "bore") => `(${p}_size == "custom" ? ${p}_${what} : stock_${what}(${p}_size))`;
  const at = `p2f_place([${p}_x, ${p}_y, ${p}_z], ${p}_dir)`;
  switch (f.kind) {
    case "hole":
      return `  ${at} translate([0, 0, -${p}_depth]) fit_hole(${p}_d, ${p}_depth + 1, ${p}_fit);`;
    case "magnet":
      if (f.sizes) return `  ${at} translate([0, 0, -${size("h")}]) fit_hole(${size("d")}, ${size("h")} + 1, ${p}_fit);`;
      return `  ${at} translate([0, 0, -${p}_h]) fit_hole(${p}_d, ${p}_h + 1, ${p}_fit);`;
    case "bearing":
      // The shaft's hole clears the inner ring and leaves a shoulder for the outer one.
      return [
        `  ${at} translate([0, 0, -${size("h")}]) fit_hole(${size("d")}, ${size("h")} + 1, ${p}_fit);`,
        `  if (${p}_shaft) ${at} translate([0, 0, -${p}_depth]) p2f_cyl((${size("bore")} + ${size("d")}) / 2, ${p}_depth);`,
      ].join("\n");
    case "screw":
      return `  ${at} translate([0, 0, -${p}_depth]) screw_hole(${p}_size, ${p}_depth, ${p}_type, ${p}_head);`;
  }
}

/** Labels of the parameters by name suffix: [English, German]. */
const LABELS: Record<string, [string, string]> = {
  d: ["Diameter", "Durchmesser"],
  h: ["Height", "Höhe"],
  fit: ["Fit", "Passung"],
  depth: ["Depth", "Tiefe"],
  size: ["Size", "Größe"],
  type: ["Kind", "Art"],
  head: ["Head", "Kopf"],
  bore: ["Bore", "Bohrung"],
  shaft: ["Shaft hole", "Loch für die Welle"],
  x: ["X", "X"],
  y: ["Y", "Y"],
  z: ["Z", "Z"],
};

const DE: Record<string, string> = {
  "Diameter of the object that goes in (mm)": "Durchmesser des Gegenstands, der hineinkommt (mm)",
  "How it fits": "Wie er sitzt",
  Loose: "Locker",
  Slides: "Gleitend",
  "Press fit": "Fest (Presssitz)",
  "Depth (mm)": "Tiefe (mm)",
  "Magnet diameter (mm)": "Magnet-Durchmesser (mm)",
  "Magnet height (mm)": "Magnet-Höhe (mm)",
  "Magnet size (diameter × height)": "Magnetgröße (Durchmesser × Höhe)",
  Custom: "Eigene Maße",
  "Bearing type (bore × outside × width, mm)": "Lagertyp (Bohrung × Außen × Breite, mm)",
  "Bearing bore (mm)": "Bohrung des Lagers (mm)",
  "Bearing outside diameter (mm)": "Außendurchmesser des Lagers (mm)",
  "Bearing width (mm)": "Breite des Lagers (mm)",
  "How the bearing sits in its pocket": "Wie das Lager in seiner Tasche sitzt",
  "Hole behind the bearing, for the shaft": "Loch hinter dem Lager, für die Welle",
  "Depth of the shaft's hole (mm)": "Tiefe des Lochs für die Welle (mm)",
  "How the magnet sits in its pocket": "Wie der Magnet in seiner Tasche sitzt",
  "Slides (to glue in)": "Gleitend (zum Einkleben)",
  "Screw size": "Schraubengröße",
  "Kind of hole (heat-set inserts only for M sizes)": "Art des Lochs (Gewindeeinsätze nur für M-Größen)",
  "Screw passes through": "Schraube geht durch",
  "Heat-set insert": "Gewindeeinsatz (einschmelzen)",
  "Screw cuts its thread": "Schraube schneidet ihr Gewinde",
  "Recess for the screw head": "Vertiefung für den Schraubenkopf",
  None: "Keine",
  "Socket head": "Zylinderkopf",
  Countersunk: "Senkkopf",
  "Depth of the hole (mm)": "Tiefe des Lochs (mm)",
  "Wood screw 3 mm": "Holzschraube 3 mm",
  "Wood screw 3.5 mm": "Holzschraube 3,5 mm",
  "Wood screw 4 mm": "Holzschraube 4 mm",
  "Wood screw 4.5 mm": "Holzschraube 4,5 mm",
  "Wood screw 5 mm": "Holzschraube 5 mm",
  "Wood screw 6 mm": "Holzschraube 6 mm",
};

/** The full part code. Same input, same code: a hand-edited part is recognised by comparing. */
export function stlPartCode(part: StlPart): string {
  const meta = { name: part.name, size: part.size, features: part.features };
  const out = [
    ...(part.print ? [part.print] : []),
    `// Adapted STL: ${part.name.replace(/[\r\n]/g, " ")}`,
    "// The imported model with fitted holes, magnet pockets and screw holes cut in. Add more with",
    '// "+ Feature" in the 3D view; editing this code by hand turns that off.',
    `// @stl-part ${JSON.stringify(meta)}`,
    "include <partailor.scad>",
    "",
  ];
  const lang: string[] = [];
  for (const f of part.features) {
    out.push(`/* [${featureGroup(f)}] */`, ...featureParams(f, part.size), "");
    lang.push(`${featureGroup(f)} => ${featureGroup(f, "de")}`);
  }
  if (part.features.length) {
    out.push("/* [Hidden] */");
    for (const f of part.features) {
      if (f.holes) out.push("// Holes of the model: [position, direction, diameter, depth, free above, free below, can be filled]", `${featureName(f)}_at = [\n  ${f.holes.map(holeRow).join(",\n  ")},\n];`);
      else out.push(`${featureName(f)}_dir = [${f.dir.map(num).join(", ")}];`);
    }
    out.push("");
  }
  const fills = part.features.filter((f) => f.holes);
  out.push("difference() {", ...(fills.length ? ["  union() {", "    stl_model();", ...fills.map(holeFill), "  }"] : ["  stl_model();"]), ...part.features.map(featureCut), "}", "");
  if (part.features.length) {
    const shown = part.features.flatMap((f) => featureParams(f, part.size));
    const names = shown.flatMap((l) => /^(\w+?)_(\w+) = /.exec(l) ?? []).filter((_, i) => i % 3 !== 0);
    const labels = (lang: 0 | 1) => {
      const entries: string[] = [];
      for (let i = 0; i < names.length; i += 2) entries.push(`// ${names[i]}_${names[i + 1]} => ${LABELS[names[i + 1]!]![lang]}`);
      return entries;
    };
    out.push("// @i18n en", ...labels(0), "");
    const text = shown.join("\n");
    out.push("// @i18n de", ...lang.map((l) => `// ${l}`), ...labels(1));
    for (const [en, de] of Object.entries(DE)) if (en !== de && text.includes(en)) out.push(`// ${en} => ${de}`);
    out.push("");
  }
  out.push(part.mesh, "");
  return out.join("\n");
}

/** Reads an adapted-STL part back from its code; undefined for any other code. */
export function parseStlPart(code: string): StlPart | undefined {
  const m = FEATURES.exec(code);
  const { mesh } = splitMesh(code);
  if (!m || !mesh) return undefined;
  try {
    const meta = JSON.parse(m[1]!) as Omit<StlPart, "mesh">;
    if (typeof meta.name !== "string" || !Array.isArray(meta.features) || !Array.isArray(meta.size)) return undefined;
    const print = takePrintLine(code).line;
    return { name: meta.name, size: meta.size, features: meta.features, ...(print === undefined ? {} : { print }), mesh };
  } catch {
    return undefined;
  }
}

/** True when the code is exactly what the generator writes, print settings aside, so features can be added and removed. */
export function isGeneratedStlPart(code: string): boolean {
  const part = parseStlPart(code);
  if (!part) return false;
  const { print: _, ...bare } = part;
  // Until December 2026 a press fit had another name in German.
  return stlPartCode(bare) === takePrintLine(code).rest.replace("\n// Press fit => Stramm\n", `\n// Press fit => ${DE["Press fit"]}\n`);
}

/** Next free number for a feature of this kind. */
export function nextFeatureNumber(features: StlFeature[], kind: StlFeatureKind): number {
  return Math.max(0, ...features.filter((f) => f.kind === kind).map((f) => f.n)) + 1;
}

/** The list with a feature tapped onto the surface. */
export function addStlFeature(features: StlFeature[], f: Omit<StlFeature, "n" | "sizes">): StlFeature[] {
  return [...features, { ...f, n: nextFeatureNumber(features, f.kind), ...(f.kind === "magnet" ? { sizes: true as const } : {}) }];
}

/** One of the model's holes as a feature changes it, seen from the end its axis points to, or from the other one. */
export function stlHole(hole: RoundHole, end: 0 | 1 = 0): StlHole {
  const s = end ? -1 : 1;
  const [above, below] = [hole.ends[end]!, hole.ends[end ? 0 : 1]!];
  const at = (k: number) => round(hole.center[k]! + (s * hole.axis[k]! * hole.depth) / 2);
  return {
    pos: [at(0), at(1), at(2)],
    dir: hole.axis.map((v) => round(s * v, 0.00001, 5)) as Vec3,
    d: round(hole.diameter),
    depth: round(hole.depth),
    // Not quite up to what is there.
    up: round(Math.max(0.01, above.room - 0.05)),
    // Through a slanted surface or a chamfer, so a wider hole comes out cleanly there too.
    down: below.open ? round(Math.max(0, Math.min(below.room - 0.05, 1 + 2 * below.slant))) : 0,
    fill: hole.round > 0.95,
  };
}

/** Whether a feature changes this hole already. */
export function holeInUse(hole: RoundHole, features: readonly StlFeature[]): boolean {
  return features.some((f) => f.holes?.some((h) => Math.hypot(...h.pos.map((v, k) => v - (h.dir[k]! * h.depth) / 2 - hole.center[k]!)) < 0.05));
}

/** The model's other holes as wide as the ones a feature changes, for changing them together; not those in use. */
export function sameHoles(f: StlFeature, holes: readonly RoundHole[], features: readonly StlFeature[]): StlHole[] {
  const first = f.holes?.[0];
  if (!first) return [];
  return holes
    .filter((h) => Math.abs(h.diameter - first.d) <= 0.05 && !holeInUse(h, features))
    // From the same side where they can be: magnets then all sit on one face.
    .map((h) => stlHole(h, h.through && h.axis.reduce((s, v, k) => s + v * first.dir[k]!, 0) < -0.5 ? 1 : 0));
}

/** The imported mesh, without what the features cut. */
export function stlPartMesh(part: Pick<StlPart, "mesh">): TriangleSoup {
  const mid = part.mesh.indexOf("], faces = [");
  const start = part.mesh.indexOf("points = [");
  const end = part.mesh.indexOf("], convexity", mid);
  if (start < 0 || mid < 0 || end < 0) return { positions: new Float32Array(0) };
  const points = part.mesh.slice(start + 10, mid).match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
  const faces = part.mesh.slice(mid + 12, end).match(/\d+/g)!.map(Number);
  const positions = new Float32Array(faces.length * 3);
  // OpenSCAD's faces run clockwise: back to the way of an STL.
  for (let i = 0; i < faces.length; i += 3)
    for (const [to, from] of [[0, 0], [1, 2], [2, 1]] as const)
      for (let k = 0; k < 3; k++) positions[(i + to) * 3 + k] = points[faces[i + from]! * 3 + k]!;
  return { positions };
}

/** A new part from an imported mesh. */
export function newStlPart(name: string, mesh: TriangleSoup): { code: string; triangles: number; openEdges: number } {
  const { mesh: m, size } = meshBlock(mesh);
  return { code: stlPartCode({ name, size, features: [], mesh: m.block }), triangles: m.triangles, openEdges: m.openEdges };
}
