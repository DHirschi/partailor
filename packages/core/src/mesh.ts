/** Triangle mesh helpers: STL parsing, bounding boxes, vertex indexing. */

export interface TriangleSoup {
  /** 9 floats per triangle (x,y,z × 3 corners), millimetres. */
  positions: Float32Array;
}

export interface IndexedMesh {
  vertices: Float32Array; // 3 floats per vertex
  triangles: Uint32Array; // 3 indices per triangle
}

export interface BoundingBox {
  min: [number, number, number];
  max: [number, number, number];
  size: [number, number, number];
}

const BINARY_HEADER = 80;
const BINARY_TRIANGLE = 50;

/** Parses binary or ASCII STL. */
export function parseStl(data: Uint8Array): TriangleSoup {
  if (isBinaryStl(data)) return parseBinaryStl(data);
  return parseAsciiStl(new TextDecoder().decode(data));
}

function isBinaryStl(data: Uint8Array): boolean {
  if (data.byteLength < BINARY_HEADER + 4) return false;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint32(BINARY_HEADER, true);
  // The size check is reliable; some binary files start with "solid" too.
  return data.byteLength === BINARY_HEADER + 4 + count * BINARY_TRIANGLE;
}

function parseBinaryStl(data: Uint8Array): TriangleSoup {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint32(BINARY_HEADER, true);
  const positions = new Float32Array(count * 9);
  let offset = BINARY_HEADER + 4;
  for (let t = 0; t < count; t++) {
    offset += 12; // skip normal
    for (let k = 0; k < 9; k++) {
      positions[t * 9 + k] = view.getFloat32(offset, true);
      offset += 4;
    }
    offset += 2; // attribute byte count
  }
  return { positions };
}

function parseAsciiStl(text: string): TriangleSoup {
  const out: number[] = [];
  const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) out.push(Number(m[1]), Number(m[2]), Number(m[3]));
  if (out.length % 9 !== 0) throw new Error("Malformed ASCII STL: vertex count is not a multiple of 3");
  return { positions: new Float32Array(out) };
}

export function boundingBox(positions: Float32Array): BoundingBox {
  if (positions.length === 0) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0] };
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[i + a]!;
      if (v < min[a]!) min[a] = v;
      if (v > max[a]!) max[a] = v;
    }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Merges identical corner positions into shared vertices (needed for 3MF). */
export function indexMesh(soup: TriangleSoup): IndexedMesh {
  const { positions } = soup;
  const lookup = new Map<string, number>();
  const vertices: number[] = [];
  const triangles = new Uint32Array(positions.length / 3);
  for (let c = 0; c < positions.length / 3; c++) {
    const x = positions[c * 3]!;
    const y = positions[c * 3 + 1]!;
    const z = positions[c * 3 + 2]!;
    const key = `${x},${y},${z}`;
    let index = lookup.get(key);
    if (index === undefined) {
      index = vertices.length / 3;
      vertices.push(x, y, z);
      lookup.set(key, index);
    }
    triangles[c] = index;
  }
  return { vertices: new Float32Array(vertices), triangles: dropDegenerate(triangles) };
}

function dropDegenerate(tris: Uint32Array): Uint32Array {
  const out: number[] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const a = tris[i]!, b = tris[i + 1]!, c = tris[i + 2]!;
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return new Uint32Array(out);
}

/** Encodes a triangle soup as binary STL. */
export function toBinaryStl(soup: TriangleSoup, header = "Partailor"): Uint8Array {
  const count = soup.positions.length / 9;
  const out = new Uint8Array(BINARY_HEADER + 4 + count * BINARY_TRIANGLE);
  out.set(new TextEncoder().encode(header.slice(0, BINARY_HEADER)));
  const view = new DataView(out.buffer);
  view.setUint32(BINARY_HEADER, count, true);
  let offset = BINARY_HEADER + 4;
  const p = soup.positions;
  for (let t = 0; t < count; t++) {
    const o = t * 9;
    const ux = p[o + 3]! - p[o]!, uy = p[o + 4]! - p[o + 1]!, uz = p[o + 5]! - p[o + 2]!;
    const vx = p[o + 6]! - p[o]!, vy = p[o + 7]! - p[o + 1]!, vz = p[o + 8]! - p[o + 2]!;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const n of [nx, ny, nz]) { view.setFloat32(offset, n, true); offset += 4; }
    for (let k = 0; k < 9; k++) { view.setFloat32(offset, p[o + k]!, true); offset += 4; }
    offset += 2;
  }
  return out;
}

/** Above this many bodies a part stays one object (a lattice or text, not separate pieces). */
export const MAX_BODIES = 32;

/**
 * Splits a mesh into its separate bodies (connected triangle shells), so pieces printed side by side
 * become separate slicer objects. A shell with negative volume is the surface of an inner cavity and
 * stays with the body around it. Bodies are ordered left to right, then front to back.
 */
export function splitBodies(mesh: IndexedMesh): IndexedMesh[] {
  const { vertices, triangles } = mesh;
  const triCount = triangles.length / 3;
  if (triCount === 0) return [mesh];

  // union-find over vertices; triangles join their three corners
  const parent = new Uint32Array(vertices.length / 3).map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    const a = find(triangles[t]!), b = find(triangles[t + 1]!), c = find(triangles[t + 2]!);
    parent[b] = a;
    parent[find(c)] = a;
  }

  const shells = new Map<number, number[]>();
  for (let t = 0; t < triCount; t++) {
    const root = find(triangles[t * 3]!);
    const list = shells.get(root);
    if (list) list.push(t);
    else shells.set(root, [t]);
  }
  if (shells.size === 1) return [mesh];

  interface Shell { tris: number[]; volume: number; min: number[]; max: number[] }
  const all: Shell[] = [...shells.values()].map((tris) => {
    let volume = 0;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const t of tris) {
      const p = [0, 1, 2].map((k) => triangles[t * 3 + k]! * 3);
      const [a, b, c] = p.map((o) => [vertices[o]!, vertices[o + 1]!, vertices[o + 2]!]) as [number[], number[], number[]];
      volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
      for (const v of [a, b, c]) for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, v[k]!);
        max[k] = Math.max(max[k]!, v[k]!);
      }
    }
    return { tris, volume, min, max };
  });

  const solids = all.filter((s) => s.volume > 0);
  if (solids.length <= 1 || solids.length > MAX_BODIES) return [mesh];
  const contains = (o: Shell, i: Shell) => [0, 1, 2].every((k) => o.min[k]! <= i.min[k]! + 1e-6 && o.max[k]! >= i.max[k]! - 1e-6);
  const size = (s: Shell) => (s.max[0]! - s.min[0]!) * (s.max[1]! - s.min[1]!) * (s.max[2]! - s.min[2]!);
  for (const cavity of all.filter((s) => s.volume <= 0)) {
    const host = solids.filter((s) => contains(s, cavity)).sort((a, b) => size(a) - size(b))[0];
    if (!host) return [mesh]; // not a plain cavity: leave the part whole
    host.tris.push(...cavity.tris);
  }

  solids.sort((a, b) => a.min[0]! - b.min[0]! || a.min[1]! - b.min[1]!);
  return solids.map((s) => {
    const remap = new Map<number, number>();
    const verts: number[] = [];
    const tris = new Uint32Array(s.tris.length * 3);
    s.tris.forEach((t, j) => {
      for (let k = 0; k < 3; k++) {
        const v = triangles[t * 3 + k]!;
        let n = remap.get(v);
        if (n === undefined) {
          n = verts.length / 3;
          verts.push(vertices[v * 3]!, vertices[v * 3 + 1]!, vertices[v * 3 + 2]!);
          remap.set(v, n);
        }
        tris[j * 3 + k] = n;
      }
    });
    return { vertices: new Float32Array(verts), triangles: tris };
  });
}

export interface FloatingBody {
  /** Height of the body's lowest point above the build plate (mm). */
  above: number;
  /** Where it is: its lowest corner and its size (mm). */
  min: [number, number, number];
  size: [number, number, number];
}

/**
 * Separate pieces that do not touch the build plate (the lowest point of the whole model): they would be
 * printed in mid-air. Typical causes are a cut that goes all the way through a wall, leaving the material
 * above it loose, or a part that is placed above another without being joined to it.
 */
export function floatingBodies(soup: TriangleSoup, tolerance = 0.05): FloatingBody[] {
  if (soup.positions.length === 0) return [];
  const bodies = splitBodies(indexMesh(soup));
  if (bodies.length < 2) return [];
  const boxes = bodies.map(({ vertices }) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < vertices.length; i += 3) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, vertices[i + k]!);
      max[k] = Math.max(max[k]!, vertices[i + k]!);
    }
    return { min, max };
  });
  const bed = Math.min(...boxes.map((b) => b.min[2]!));
  return boxes
    .filter((b) => b.min[2]! > bed + tolerance)
    .map((b) => ({
      above: b.min[2]! - bed,
      min: b.min as [number, number, number],
      size: [0, 1, 2].map((k) => b.max[k]! - b.min[k]!) as [number, number, number],
    }));
}

/** One line per floating piece, for Claude and the console. */
export function floatingReport(floating: FloatingBody[]): string[] {
  const mm = (n: number) => n.toFixed(1);
  return floating.map(
    (f) =>
      `ERROR: A separate piece (${f.size.map(mm).join(" × ")} mm) floats ${mm(f.above)} mm above the build plate and would print in mid-air. ` +
      "Connect it to the rest (e.g. a cut goes all the way through a wall) or move it down to z = 0.",
  );
}

/** Why OpenSCAD ended without a result, when its log has no ERROR line: its own words instead of only an exit code. */
export function exitError(log: string[], exitCode: number): string {
  if (log.some((l) => /top level object is empty/i.test(l))) return "ERROR: The model produced no 3D geometry.";
  if (log.some((l) => /top level object is not a 3D object/i.test(l))) return "ERROR: The model is only 2D. Give it a height, e.g. with linear_extrude().";
  const reason = log.filter((l) => l.trim() && !/^Could not initialize localization/.test(l)).at(-1)?.trim();
  return `ERROR: OpenSCAD exited with code ${exitCode}${reason ? `: ${reason}` : ""}`;
}
