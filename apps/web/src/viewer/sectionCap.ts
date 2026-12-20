/**
 * The cut face of a section, as a printer would fill it: walls and top/bottom skins solid, the rest
 * sparse infill. Works on the rendered triangles: slice them with the plane, join the segments into
 * outlines, then shrink the outline by the walls and drop what lies within the skins.
 *
 * Everything is in plane coordinates (u, v): for a cut across Z these are X and Y; across X they are
 * Y and Z; across Y they are X and Z. So for X and Y cuts, v is the height.
 */
import ClipperLib from "clipper-lib";
import type { PrintSettings } from "@partailor/core";

export type Axis = 0 | 1 | 2;
export type Pt = [number, number];
/** An outline with its holes, in millimetres. */
export interface Shape2 {
  outer: Pt[];
  holes: Pt[][];
}
export interface CapRegions {
  /** Walls and skins (or the whole face when there are no print settings: then it is hatched). */
  solid: Shape2[];
  /** Sparse infill. */
  sparse: Shape2[];
}

type Path = ClipperLib.IntPoint[];
type Paths = Path[];

/** Clipper works in integers: micrometres. */
const SCALE = 1000;
/** Line width of a 0.4 mm nozzle, as the slicers use it. */
export const LINE_WIDTH = 0.42;

/** The two in-plane axes for a cut across `axis`: the second one is Z for X and Y cuts. */
export const planeAxes = (axis: Axis): [number, number] => (axis === 2 ? [0, 1] : axis === 0 ? [1, 2] : [0, 2]);

/** Solid shells of the slicer defaults (Bambu Studio: top 5 layers but at least 1 mm, bottom 3 layers). */
export function skins(settings: Pick<PrintSettings, "layer">): { top: number; bottom: number } {
  return { top: Math.max(5 * settings.layer, 1), bottom: 3 * settings.layer };
}

/** The outlines where the plane `x[axis] = c` cuts the triangles, as clean polygons (even-odd). */
export function slice(positions: Float32Array, axis: Axis, c: number): Paths {
  const [ua, va] = planeAxes(axis);
  const ends = new Map<string, number[]>(); // point key -> segment ids
  const segs: [Pt, Pt][] = [];
  const key = (p: Pt) => `${Math.round(p[0] * SCALE)},${Math.round(p[1] * SCALE)}`;
  const cross = (i: number, j: number): Pt => {
    // Always from the lower index, so both triangles of an edge compute the very same point.
    if (j < i) [i, j] = [j, i];
    const di = positions[i + axis]! - c;
    const dj = positions[j + axis]! - c;
    const t = di / (di - dj);
    return [positions[i + ua]! + t * (positions[j + ua]! - positions[i + ua]!), positions[i + va]! + t * (positions[j + va]! - positions[i + va]!)];
  };
  for (let t = 0; t + 8 < positions.length; t += 9) {
    const idx = [t, t + 3, t + 6];
    const above = idx.map((i) => positions[i + axis]! >= c);
    const n = above.filter(Boolean).length;
    if (n === 0 || n === 3) continue;
    // The lone vertex on one side, and the edges from it to the other two.
    const lone = above.findIndex((a) => a === (n === 1));
    const a = idx[lone]!, b = idx[(lone + 1) % 3]!, d = idx[(lone + 2) % 3]!;
    const seg: [Pt, Pt] = [cross(a, b), cross(a, d)];
    const id = segs.push(seg) - 1;
    for (const p of seg) {
      const k = key(p);
      const list = ends.get(k);
      if (list) list.push(id);
      else ends.set(k, [id]);
    }
  }
  // Walk from segment to segment through shared end points.
  const used = new Uint8Array(segs.length);
  const loops: Paths = [];
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue;
    used[s] = 1;
    const loop: Path = [];
    const [first, second] = segs[s]!;
    loop.push({ X: Math.round(first[0] * SCALE), Y: Math.round(first[1] * SCALE) });
    let at = second;
    for (;;) {
      loop.push({ X: Math.round(at[0] * SCALE), Y: Math.round(at[1] * SCALE) });
      const next = ends.get(key(at))?.find((id) => !used[id]);
      if (next === undefined) break;
      used[next] = 1;
      const [p, q] = segs[next]!;
      at = key(p) === key(at) ? q : p;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return op(ClipperLib.ClipType.ctUnion, loops, [], ClipperLib.PolyFillType.pftEvenOdd);
}

function op(type: ClipperLib.ClipType, subject: Paths, clip: Paths, fill = ClipperLib.PolyFillType.pftNonZero): Paths {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip, ClipperLib.PolyType.ptClip, true);
  const out: Paths = [];
  c.Execute(type, out, fill, fill);
  return out;
}

function inflate(paths: Paths, mm: number): Paths {
  const o = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
  o.AddPaths(paths, ClipperLib.JoinType.jtMiter, ClipperLib.EndType.etClosedPolygon);
  const out: Paths = [];
  o.Execute(out, mm * SCALE);
  return out;
}
const and = (a: Paths, b: Paths) => op(ClipperLib.ClipType.ctIntersection, a, b);
const translate = (paths: Paths, dv: number): Paths => paths.map((p) => p.map((q) => ({ X: q.X, Y: q.Y + Math.round(dv * SCALE) })));

/**
 * The cut face split into solid (walls, skins) and sparse infill. `c` is where the plane cuts; without
 * print settings the whole face counts as solid.
 */
export function sectionRegions(positions: Float32Array, axis: Axis, c: number, settings?: PrintSettings): CapRegions {
  const face = slice(positions, axis, c);
  if (!settings || settings.infill >= 100) return { solid: toShapes(face), sparse: [] };
  const { top, bottom } = skins(settings);
  let sparse = inflate(face, -settings.walls * LINE_WIDTH);
  if (axis === 2) {
    // Sparse only where there is part above and below within the skin thickness.
    sparse = and(and(sparse, slice(positions, axis, c + top)), slice(positions, axis, c - bottom));
  } else {
    // Here v is the height: the face moved down by `top` covers what has part `top` above it.
    sparse = and(and(sparse, translate(face, -top)), translate(face, bottom));
  }
  const solid = op(ClipperLib.ClipType.ctDifference, face, sparse);
  return { solid: toShapes(solid), sparse: toShapes(sparse) };
}

/** Outlines with their holes, from Clipper's nesting (islands inside holes become shapes of their own). */
export function toShapes(paths: Paths): Shape2[] {
  const c = new ClipperLib.Clipper();
  c.AddPaths(paths, ClipperLib.PolyType.ptSubject, true);
  const tree = new ClipperLib.PolyTree();
  c.Execute(ClipperLib.ClipType.ctUnion, tree, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const mm = (p: Path): Pt[] => p.map((q) => [q.X / SCALE, q.Y / SCALE]);
  const out: Shape2[] = [];
  const visit = (node: ClipperLib.PolyNode) => {
    for (const outer of node.Childs()) {
      out.push({ outer: mm(outer.Contour()), holes: outer.Childs().map((h) => mm(h.Contour())) });
      for (const hole of outer.Childs()) visit(hole);
    }
  };
  visit(tree);
  return out;
}

/** Area of shapes in mm², holes subtracted. */
export function shapesArea(shapes: Shape2[]): number {
  const ring = (pts: Pt[]) => Math.abs(pts.reduce((sum, p, i) => {
    const q = pts[(i + 1) % pts.length]!;
    return sum + p[0] * q[1] - q[0] * p[1];
  }, 0)) / 2;
  return shapes.reduce((sum, s) => sum + ring(s.outer) - s.holes.reduce((h, p) => h + ring(p), 0), 0);
}
