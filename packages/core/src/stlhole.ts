/**
 * Finds the round holes in an imported mesh, so a hole of a downloaded model can get the user's fit. An STL has no
 * holes, only triangles: a hole is a wall of facets that bend towards each other around one axis, at one distance.
 * Slots, rounded corners, hexagonal pockets and cones are not round holes and are left out.
 */
import { boundingBox, type TriangleSoup } from "./mesh.js";
import type { Vec3 } from "./stlpart.js";

export interface HoleEnd {
  open: boolean;
  /** Free length in front of the hole's rim (mm), at most the size of the model: a tool can come from there. */
  room: number;
  /** How much further the wall goes on one side only, where the surface is slanted or curved (mm). */
  slant: number;
}

export interface RoundHole {
  /** Middle of the hole on its axis. */
  center: Vec3;
  /** Unit vector along the hole; the end it points to is open, if only one is. */
  axis: Vec3;
  /** What lies beyond the end the axis points to, and beyond the other one. */
  ends: [HoleEnd, HoleEnd];
  /** Diameter of the circle through the wall's corners (mm). */
  diameter: number;
  /** Free width between the flats: what really fits through a coarse hole (mm). */
  clear: number;
  /** Length over which the wall goes all the way round (mm). */
  depth: number;
  /** Open at both ends, and not narrower behind one of them. */
  through: boolean;
  /**
   * Share of the circle that has a wall: 1, or less for a teardrop or a hole cut by an edge. Such a hole can be bored
   * wider, but not made smaller: the filling would stick out where the wall is missing.
   */
  round: number;
  /** The mesh's triangles on the wall, to highlight or tap. */
  triangles: number[];
}

/** Bends between neighbouring facets: less is flat, more is a corner (a hexagon has 60°, an octagon 45°). */
const FLAT = Math.cos((0.5 * Math.PI) / 180);
const CORNER = Math.cos((50 * Math.PI) / 180);
/** So far a facet may lean from the axis; rounded coordinates tilt small facets. */
const LEAN = 0.03;
/** A slot's ends and a rounded corner go half round at most. */
const MIN_ROUND = 0.6;
const MIN_DIAMETER = 0.8;
const BINS = 72;

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const along = (p: Vec3, d: Vec3, t: number): Vec3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];

interface Topology {
  count: number;
  corner: (t: number, c: number) => Vec3;
  normals: Vec3[];
  areas: number[];
  /** Neighbour over each edge (3 per triangle), -1 when there is none or the surfaces bend outwards or sharply. */
  wall: Int32Array;
  /** Edges (triangle × 3 + edge) where two facets bend towards each other: every hole wall has some. */
  bends: number[];
}

function topology(soup: TriangleSoup): Topology {
  const p = soup.positions;
  const count = Math.floor(p.length / 9);
  const corner = (t: number, c: number): Vec3 => [p[t * 9 + c * 3]!, p[t * 9 + c * 3 + 1]!, p[t * 9 + c * 3 + 2]!];
  const ids = new Int32Array(count * 3);
  const index = new Map<string, number>();
  const normals: Vec3[] = [];
  const areas: number[] = [];
  for (let t = 0; t < count; t++) {
    for (let c = 0; c < 3; c++) {
      const key = corner(t, c).map((v) => Math.round(v * 1000)).join();
      let id = index.get(key);
      if (id === undefined) index.set(key, (id = index.size));
      ids[t * 3 + c] = id;
    }
    const n = cross(sub(corner(t, 1), corner(t, 0)), sub(corner(t, 2), corner(t, 0)));
    normals.push(unit(n));
    areas.push(Math.hypot(...n) / 2);
  }
  const open = new Map<number, number>();
  const wall = new Int32Array(count * 3).fill(-1);
  const bends: number[] = [];
  const size = index.size;
  for (let e = 0; e < count * 3; e++) {
    const t = Math.floor(e / 3);
    const a = ids[e]!;
    const b = ids[t * 3 + ((e + 1) % 3)]!;
    if (a === b) continue;
    // The neighbour runs along the edge the other way.
    const other = open.get(b * size + a);
    if (other === undefined) {
      open.set(a * size + b, e);
      continue;
    }
    open.delete(b * size + a);
    const u = Math.floor(other / 3);
    const cos = dot(normals[t]!, normals[u]!);
    if (cos < CORNER) continue;
    if (cos < FLAT) {
      const tip = corner(u, ((other % 3) + 2) % 3);
      if (dot(sub(tip, corner(t, 0)), normals[t]!) <= 0) continue;
      bends.push(e);
    }
    wall[e] = u;
    wall[other] = t;
  }
  return { count, corner, normals, areas, wall, bends };
}

/** The facets reachable from a triangle that stand along the axis. */
function grow(topo: Topology, start: number, axis: Vec3): number[] {
  const seen = new Set([start]);
  const out = [start];
  for (let i = 0; i < out.length; i++) {
    for (let c = 0; c < 3; c++) {
      const next = topo.wall[out[i]! * 3 + c]!;
      if (next < 0 || seen.has(next) || Math.abs(dot(topo.normals[next]!, axis)) > LEAN) continue;
      seen.add(next);
      out.push(next);
    }
  }
  return out;
}

/** The direction most square to all the facets: two small facets alone leave the axis half a degree off. */
function straighten(topo: Topology, region: number[], axis: Vec3): Vec3 {
  const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  let total = 0;
  for (const t of region) {
    const n = topo.normals[t]!;
    const w = topo.areas[t]!;
    total += w;
    for (let i = 0; i < 9; i++) m[i]! += w * n[Math.floor(i / 3)]! * n[i % 3]!;
  }
  // Inverse iteration finds the direction the normals have least of; the small extra keeps it solvable.
  const [a, b, c] = [0, 1, 2].map((i): Vec3 => [m[i * 3]!, m[i * 3 + 1]!, m[i * 3 + 2]!].map((v, k) => v / total + (i === k ? 1e-6 : 0)) as Vec3) as [Vec3, Vec3, Vec3];
  const [bc, ca, ab] = [cross(b, c), cross(c, a), cross(a, b)];
  let x = axis;
  for (let i = 0; i < 4; i++) x = unit([0, 1, 2].map((k) => bc[k]! * x[0] + ca[k]! * x[1] + ab[k]! * x[2]) as Vec3);
  return dot(x, axis) < 0 ? [-x[0], -x[1], -x[2]] : x;
}

type Point = [number, number];
/** A facet seen along the axis: a line, and how far it reaches along the axis. */
interface Facet {
  t: number;
  a: Point;
  b: Point;
  z0: number;
  z1: number;
}

function circleThrough(a: Point, b: Point, c: Point): [number, number, number] | undefined {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return undefined;
  const [aa, bb, cc] = [a, b, c].map(([x, y]) => x * x + y * y) as [number, number, number];
  const x = (aa * (b[1] - c[1]) + bb * (c[1] - a[1]) + cc * (a[1] - b[1])) / d;
  const y = (aa * (c[0] - b[0]) + bb * (a[0] - c[0]) + cc * (b[0] - a[0])) / d;
  return [x, y, Math.hypot(a[0] - x, a[1] - y)];
}

/** Least-squares circle (Kåsa). */
function fitCircle(points: Point[]): [number, number, number] | undefined {
  const n = points.length;
  const mx = points.reduce((s, q) => s + q[0], 0) / n;
  const my = points.reduce((s, q) => s + q[1], 0) / n;
  let [uu, uv, vv, uuu, vvv, uvv, vuu] = [0, 0, 0, 0, 0, 0, 0];
  for (const [x, y] of points) {
    const [u, v] = [x - mx, y - my];
    uu += u * u; uv += u * v; vv += v * v; uuu += u * u * u; vvv += v * v * v; uvv += u * v * v; vuu += v * u * u;
  }
  const det = uu * vv - uv * uv;
  if (Math.abs(det) < 1e-12) return undefined;
  const [p, q] = [(uuu + uvv) / 2, (vvv + vuu) / 2];
  const [u, v] = [(p * vv - q * uv) / det, (q * uu - p * uv) / det];
  return [u + mx, v + my, Math.sqrt(u * u + v * v + (uu + vv) / n)];
}

const tolerance = (r: number) => Math.max(0.015, r * 0.004);

/** The facets on a circle, and per direction how far the wall reaches along the axis. */
function onCircle(facets: Facet[], [x, y, r]: [number, number, number]) {
  const tol = tolerance(r);
  const near = (q: Point) => Math.abs(Math.hypot(q[0] - x, q[1] - y) - r) <= tol;
  const from = new Array<number>(BINS).fill(Infinity);
  const to = new Array<number>(BINS).fill(-Infinity);
  let widest = 0;
  const on = facets.filter((f) => {
    if (!near(f.a) || !near(f.b)) return false;
    const a = Math.atan2(f.a[1] - y, f.a[0] - x);
    let turn = Math.atan2(f.b[1] - y, f.b[0] - x) - a;
    if (turn > Math.PI) turn -= 2 * Math.PI;
    if (turn < -Math.PI) turn += 2 * Math.PI;
    if (Math.abs(turn) > 1) return false; // a flat side between two arcs
    widest = Math.max(widest, Math.abs(turn));
    const [lo, hi] = turn < 0 ? [a + turn, a] : [a, a + turn];
    for (let i = Math.ceil((lo / (2 * Math.PI)) * BINS - 0.5); (i + 0.5) / BINS <= hi / (2 * Math.PI); i++) {
      const bin = ((i % BINS) + BINS) % BINS;
      from[bin] = Math.min(from[bin]!, f.z0);
      to[bin] = Math.max(to[bin]!, f.z1);
    }
    return true;
  });
  const hit = from.flatMap((v, i) => (v === Infinity ? [] : [i]));
  const [starts, stops] = [hit.map((i) => from[i]!), hit.map((i) => to[i]!)];
  return { on, round: hit.length / BINS, widest, from: Math.max(...starts), to: Math.min(...stops), first: Math.min(...starts), last: Math.max(...stops) };
}

/** The circle most of the facets lie on: from points spread over the wall, as a teardrop has flat sides too. */
function bestCircle(facets: Facet[]) {
  const unique = new Map<string, Point>();
  for (const f of facets) for (const q of [f.a, f.b]) unique.set(`${Math.round(q[0] * 200)},${Math.round(q[1] * 200)}`, q);
  const points = [...unique.values()];
  if (points.length < 6) return undefined;
  let best: { circle: [number, number, number]; got: ReturnType<typeof onCircle> } | undefined;
  const consider = (circle: [number, number, number] | undefined) => {
    if (!circle || circle[2] < MIN_DIAMETER / 2 || circle[2] > 500) return;
    const got = onCircle(facets, circle);
    if (!best || got.round > best.got.round) best = { circle, got };
  };
  consider(fitCircle(points));
  const n = points.length;
  for (let i = 0; i < 24 && !(best && best.got.round > 0.98); i++) {
    const s = Math.floor((i * n) / 24);
    const step = Math.max(1, Math.floor(n / (i % 2 ? 4 : 8)));
    consider(circleThrough(points[s]!, points[(s + step) % n]!, points[(s + 2 * step) % n]!));
  }
  if (!best) return undefined;
  consider(fitCircle(best.got.on.flatMap((f) => [f.a, f.b])));
  return best;
}

/** How much of the wall's rim goes on bending: a ring of a sphere or of a bowl does, a hole ends at an edge. */
function smoothlyOn(topo: Topology, inside: ReadonlySet<number>): number {
  let rim = 0;
  let smooth = 0;
  for (const t of inside) {
    for (let c = 0; c < 3; c++) {
      const next = topo.wall[t * 3 + c]!;
      if (inside.has(next)) continue;
      const length = Math.hypot(...sub(topo.corner(t, (c + 1) % 3), topo.corner(t, c)));
      rim += length;
      if (next >= 0) smooth += length;
    }
  }
  return rim ? smooth / rim : 0;
}

/** Distance along a ray to the first triangle it meets; `entering` counts only surfaces that face the ray. */
function firstHit(topo: Topology, from: Vec3, dir: Vec3, entering = false): number {
  let best = Infinity;
  for (let t = 0; t < topo.count; t++) {
    const n = topo.normals[t]!;
    const slope = dot(n, dir);
    if (Math.abs(slope) < 1e-9 || (entering && slope > 0)) continue;
    const a = topo.corner(t, 0);
    const d = dot(sub(a, from), n) / slope;
    if (d <= 1e-6 || d >= best) continue;
    const q = along(from, dir, d);
    const [b, c] = [topo.corner(t, 1), topo.corner(t, 2)];
    const inside = (u: Vec3, v: Vec3) => dot(cross(sub(v, u), sub(q, u)), n) >= -1e-9;
    if (inside(a, b) && inside(b, c) && inside(c, a)) best = d;
  }
  return best;
}

/** A wall that bends round an axis, or a part of one. */
interface Wall {
  region: number[];
  axis: Vec3;
  /** Middle of its circle, and the circle's radius. */
  center: Vec3;
  r: number;
  got: ReturnType<typeof onCircle>;
}

function measureWall(topo: Topology, region: number[], axis: Vec3): Wall | undefined {
  const e1 = unit(Math.abs(axis[0]) < 0.9 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]));
  const e2 = cross(axis, e1);
  const facets = region.map((t): Facet => {
    const q = [0, 1, 2].map((c) => topo.corner(t, c));
    const flat = q.map((v): Point => [dot(v, e1), dot(v, e2)]);
    const z = q.map((v) => dot(v, axis));
    let [a, b, far] = [flat[0]!, flat[1]!, -1];
    for (const [i, j] of [[0, 1], [1, 2], [2, 0]] as const) {
      const d = Math.hypot(flat[i]![0] - flat[j]![0], flat[i]![1] - flat[j]![1]);
      if (d > far) [a, b, far] = [flat[i]!, flat[j]!, d];
    }
    return { t, a, b, z0: Math.min(...z), z1: Math.max(...z) };
  });
  const best = bestCircle(facets);
  if (!best || !best.got.on.length) return undefined;
  const { circle: [x, y, fitted], got } = best;
  // Corners made by cutting a facet lie a little inside the circle, so the average would be too small.
  const reach = got.on.flatMap((f) => [f.a, f.b]).map((q) => Math.hypot(q[0] - x, q[1] - y)).sort((p, q) => p - q);
  const r = reach[Math.floor(reach.length * 0.8)] ?? fitted;
  const mid = (got.from + got.to) / 2;
  return { region, axis, r, got, center: [0, 1, 2].map((k) => e1[k]! * x + e2[k]! * y + axis[k]! * mid) as Vec3 };
}

/**
 * Two parts of one wall: some programs write a hole as two halves that do not share their corners, and a hole crossing
 * it can cut it in two (so a gap as wide as the hole is allowed).
 */
function sameWall(a: Wall, b: Wall): boolean {
  if (Math.abs(dot(a.axis, b.axis)) < 0.9995 || Math.abs(a.r - b.r) > 2 * tolerance(a.r)) return false;
  const d = sub(b.center, a.center);
  const apart = dot(d, a.axis);
  return Math.hypot(...along(d, a.axis, -apart)) < 3 * tolerance(a.r) && Math.abs(apart) < (a.got.to - a.got.from + b.got.to - b.got.from) / 2 + 2 * a.r;
}

export function findRoundHoles(soup: TriangleSoup): RoundHole[] {
  const topo = topology(soup);
  const done = new Uint8Array(topo.count * 3);
  const walls: Wall[] = [];
  const parts: Wall[] = [];
  for (const edge of topo.bends) {
    const t = Math.floor(edge / 3);
    if (done[edge]) continue;
    // Both facets stand along the axis, so it is square to both normals.
    const rough = unit(cross(topo.normals[t]!, topo.normals[topo.wall[edge]!]!));
    const first = grow(topo, t, rough);
    const axis = first.length < 5 ? rough : straighten(topo, first, rough);
    const region = grow(topo, t, axis);
    // Not again from the next edge of the same wall, whether it is a hole or not. Only edges inside the region: where
    // two holes cross, a facet of the one can turn up in a try for the other.
    const inside = new Set(region);
    for (const r of region) for (let c = 0; c < 3; c++) if (inside.has(topo.wall[r * 3 + c]!)) done[r * 3 + c] = 1;
    if (region.length < 5) continue;
    const wall = measureWall(topo, region, axis);
    if (!wall || (wall.got.to - wall.got.from < wall.r && smoothlyOn(topo, inside) > 0.6)) continue;
    if (wall.got.round >= 0.95) walls.push(wall);
    else if (wall.got.round >= 0.15) parts.push(wall);
  }
  while (parts.length) {
    let wall = parts.pop()!;
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!sameWall(wall, parts[i]!)) continue;
      const region = [...new Set([...wall.region, ...parts[i]!.region])];
      const joined = measureWall(topo, region, straighten(topo, region, wall.axis));
      if (!joined || joined.got.round <= wall.got.round) continue;
      wall = joined;
      parts.splice(i, 1);
      i = parts.length;
    }
    walls.push(wall);
  }

  const { size } = boundingBox(soup.positions);
  const far = Math.hypot(...size);
  // Holes that are closed at both ends are left out: nothing gets in.
  return walls.flatMap(({ axis, center, r, got }): RoundHole[] => {
    const depth = got.to - got.from;
    if (got.round < MIN_ROUND || depth < 0.2 || r < MIN_DIAMETER / 2) return [];
    const side = unit(Math.abs(axis[0]) < 0.9 ? cross(axis, [1, 0, 0]) : cross(axis, [0, 1, 0]));
    const other = cross(axis, side);
    const clear = r * Math.cos(got.widest / 2);
    /** Eight points around the hole at a distance from its axis, that far along `dir` from its middle. */
    const around = (dir: Vec3, at: number, t: number) =>
      Array.from({ length: 8 }, (_, i) => along(along(along(center, dir, t), side, Math.cos((i * Math.PI) / 4) * at), other, Math.sin((i * Math.PI) / 4) * at));
    const end = (dir: Vec3, slant: number): HoleEnd & { closed: boolean } => {
      // A floor, or a narrower hole goes on behind: a bearing's seat ends at its shoulder, and nothing gets in from there.
      const shoulder = around(dir, clear - Math.min(0.1, r * 0.1), depth / 2 - 0.05).filter((p) => firstHit(topo, p, dir, true) <= 0.2 + slant).length >= 6;
      // A floor may be a cone, from a drill or for printing without supports.
      const open = !shoulder && firstHit(topo, center, dir) >= depth / 2 + r * 1.2 + 0.05;
      if (!open) return { open, room: 0, slant: 0, closed: shoulder };
      // From just inside the rim, so a ledge right at the end counts.
      let room = far;
      for (const rim of around(dir, r + 0.05, depth / 2 - 0.02)) room = Math.min(room, Math.max(0, firstHit(topo, rim, dir, true) - 0.02));
      return { open, room, slant, closed: false };
    };
    const back: Vec3 = [-axis[0], -axis[1], -axis[2]];
    const [{ closed: c1, ...front }, { closed: c2, ...rear }] = [end(axis, got.last - got.to), end(back, got.from - got.first)];
    if (c1 && c2) return [];
    const turned = !front.open && rear.open;
    return [{
      center,
      axis: turned ? back : axis,
      ends: turned ? [rear, front] : [front, rear],
      diameter: 2 * r,
      clear: 2 * clear,
      depth,
      through: front.open && rear.open,
      round: got.round,
      triangles: got.on.map((f) => f.t),
    }];
  });
}
