/**
 * Checks of a rendered part before printing: faces that overhang too steeply (they need supports) and walls
 * thinner than two extrusion lines (they print weak or with gaps). Both work on the triangle soup the viewer
 * shows (9 floats per triangle) and flag triangles, so the viewer can colour them.
 */

export interface Flagged {
  /** 1 for each flagged triangle. */
  flags: Uint8Array;
  /** Total area of the flagged triangles (mm²). */
  area: number;
  count: number;
}

/** Nothing found when it is less than `minArea` (mm²): hair-thin ledges and slivers of the mesh do not matter in print. */
export function noticeable(found: Flagged, minArea: number): Flagged {
  return found.area >= minArea ? found : { flags: new Uint8Array(found.flags.length), area: 0, count: 0 };
}

/** Faces this close to the lowest point lie on the bed and need no support. */
const BED_TOLERANCE = 0.05;

/**
 * Faces facing down more steeply than `maxAngle` degrees from vertical, except those lying on the bed.
 * 45° is what FDM printers bridge without supports.
 */
export function overhangs(positions: Float32Array, maxAngle = 45): Flagged {
  const n = positions.length / 9;
  const flags = new Uint8Array(n);
  let minZ = Infinity;
  for (let i = 2; i < positions.length; i += 3) minZ = Math.min(minZ, positions[i]!);
  // A face tilted maxAngle from vertical has nz = -sin(maxAngle).
  const limit = -Math.sin((maxAngle * Math.PI) / 180);
  let area = 0;
  let count = 0;
  for (let t = 0; t < n; t++) {
    const tri = triangle(positions, t);
    if (!tri) continue;
    const { normal, area: a } = tri;
    if (normal[2] >= limit) continue;
    const o = t * 9;
    if (Math.max(positions[o + 2]!, positions[o + 5]!, positions[o + 8]!) <= minZ + BED_TOLERANCE) continue;
    flags[t] = 1;
    area += a;
    count++;
  }
  return { flags, area, count };
}

type V = [number, number, number];

function triangle(p: Float32Array, t: number): { normal: V; area: number; centre: V } | undefined {
  const o = t * 9;
  const ux = p[o + 3]! - p[o]!, uy = p[o + 4]! - p[o + 1]!, uz = p[o + 5]! - p[o + 2]!;
  const vx = p[o + 6]! - p[o]!, vy = p[o + 7]! - p[o + 1]!, vz = p[o + 8]! - p[o + 2]!;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz);
  if (len === 0) return undefined;
  return {
    normal: [nx / len, ny / len, nz / len],
    area: len / 2,
    centre: [(p[o]! + p[o + 3]! + p[o + 6]!) / 3, (p[o + 1]! + p[o + 4]! + p[o + 7]!) / 3, (p[o + 2]! + p[o + 5]! + p[o + 8]!) / 3],
  };
}

/** Uniform grid of triangle bounding boxes, for short ray queries. */
class Grid {
  private readonly cells = new Map<number, number[]>();
  private readonly min: V;
  private readonly dims: V;

  constructor(
    private readonly p: Float32Array,
    private readonly size: number,
  ) {
    const lo: V = [Infinity, Infinity, Infinity];
    const hi: V = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      const k = i % 3;
      lo[k] = Math.min(lo[k]!, p[i]!);
      hi[k] = Math.max(hi[k]!, p[i]!);
    }
    this.min = lo;
    this.dims = [0, 1, 2].map((k) => Math.max(1, Math.ceil((hi[k]! - lo[k]!) / size) + 1)) as V;
    for (let t = 0; t < p.length / 9; t++) {
      const o = t * 9;
      const a: V = [Infinity, Infinity, Infinity];
      const b: V = [-Infinity, -Infinity, -Infinity];
      for (let c = 0; c < 3; c++)
        for (let k = 0; k < 3; k++) {
          a[k] = Math.min(a[k]!, p[o + c * 3 + k]!);
          b[k] = Math.max(b[k]!, p[o + c * 3 + k]!);
        }
      this.forCells(a, b, (key) => {
        const list = this.cells.get(key);
        if (list) list.push(t);
        else this.cells.set(key, [t]);
      });
    }
  }

  private cell(v: number, k: number) {
    return Math.min(this.dims[k]! - 1, Math.max(0, Math.floor((v - this.min[k]!) / this.size)));
  }

  private forCells(a: V, b: V, fn: (key: number) => void) {
    const [x0, y0, z0] = [0, 1, 2].map((k) => this.cell(a[k]!, k));
    const [x1, y1, z1] = [0, 1, 2].map((k) => this.cell(b[k]!, k));
    for (let x = x0!; x <= x1!; x++)
      for (let y = y0!; y <= y1!; y++) for (let z = z0!; z <= z1!; z++) fn((x * this.dims[1] + y) * this.dims[2] + z);
  }

  /** Triangles whose boxes touch the box around a segment. */
  near(from: V, to: V): Set<number> {
    const out = new Set<number>();
    const a = [0, 1, 2].map((k) => Math.min(from[k]!, to[k]!)) as V;
    const b = [0, 1, 2].map((k) => Math.max(from[k]!, to[k]!)) as V;
    this.forCells(a, b, (key) => {
      for (const t of this.cells.get(key) ?? []) out.add(t);
    });
    return out;
  }

  /** Distance along dir to triangle t (Möller–Trumbore), or undefined. */
  hit(t: number, from: V, dir: V): number | undefined {
    const p = this.p;
    const o = t * 9;
    const e1 = [p[o + 3]! - p[o]!, p[o + 4]! - p[o + 1]!, p[o + 5]! - p[o + 2]!];
    const e2 = [p[o + 6]! - p[o]!, p[o + 7]! - p[o + 1]!, p[o + 8]! - p[o + 2]!];
    const h = [dir[1] * e2[2]! - dir[2] * e2[1]!, dir[2] * e2[0]! - dir[0] * e2[2]!, dir[0] * e2[1]! - dir[1] * e2[0]!];
    const det = e1[0]! * h[0]! + e1[1]! * h[1]! + e1[2]! * h[2]!;
    if (Math.abs(det) < 1e-12) return undefined;
    const s = [from[0] - p[o]!, from[1] - p[o + 1]!, from[2] - p[o + 2]!];
    const u = (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]!) / det;
    if (u < 0 || u > 1) return undefined;
    const q = [s[1]! * e1[2]! - s[2]! * e1[1]!, s[2]! * e1[0]! - s[0]! * e1[2]!, s[0]! * e1[1]! - s[1]! * e1[0]!];
    const v = (dir[0] * q[0]! + dir[1] * q[1]! + dir[2] * q[2]!) / det;
    if (v < 0 || u + v > 1) return undefined;
    return (e2[0]! * q[0]! + e2[1]! * q[1]! + e2[2]! * q[2]!) / det;
  }
}

/** How squarely the two sides of a wall must face away from each other (cosine). */
const WALL_FACING = 0.75;

/**
 * Faces behind which the material is thinner than `minWall` (two lines of a 0.4 mm nozzle by default): a ray
 * from the face into the part leaves it again too soon. Only exits through a face turned the other way count: two
 * faces that meet in an edge of more than about 40° are a chamfer or a thread's end, not a wall.
 */
export function thinWalls(positions: Float32Array, minWall = 0.8): Flagged {
  const n = positions.length / 9;
  const flags = new Uint8Array(n);
  if (n === 0) return { flags, area: 0, count: 0 };
  const grid = new Grid(positions, Math.max(minWall * 2, 1));
  let area = 0;
  let count = 0;
  const start = 1e-3;
  for (let t = 0; t < n; t++) {
    const tri = triangle(positions, t);
    if (!tri || tri.area < 1e-6) continue;
    const dir: V = [-tri.normal[0], -tri.normal[1], -tri.normal[2]];
    const from: V = [tri.centre[0] + dir[0] * start, tri.centre[1] + dir[1] * start, tri.centre[2] + dir[2] * start];
    const to: V = [from[0] + dir[0] * minWall, from[1] + dir[1] * minWall, from[2] + dir[2] * minWall];
    for (const other of grid.near(from, to)) {
      if (other === t) continue;
      const o = triangle(positions, other);
      // The exit face looks along the ray (its outward normal points the way the ray goes).
      if (!o || o.normal[0] * dir[0] + o.normal[1] * dir[1] + o.normal[2] * dir[2] < WALL_FACING) continue;
      const d = grid.hit(other, from, dir);
      if (d !== undefined && d > 0 && d < minWall - start) {
        flags[t] = 1;
        area += tri.area;
        count++;
        break;
      }
    }
  }
  return { flags, area, count };
}
