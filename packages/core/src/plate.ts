/**
 * Lays out several pieces on build plates (the chosen printer's, by default a Bambu Lab P2S with 256 × 256 mm) for
 * one 3MF: rows in the middle of the plate, a new plate when one is full. Bambu Studio shows plate n at an offset
 * of 1.2 bed widths per column.
 */
import { indexMesh, type IndexedMesh } from "./mesh.js";

export const P2S_BED = 256;
/** A plate's width (x) and depth (y) in mm; a single number means a square plate. */
export type Bed = number | readonly [number, number] | readonly number[];
const bedSize = (bed: Bed): [number, number] => (typeof bed === "number" ? [bed, bed] : [bed[0]!, bed[1]!]);
/** Bambu Studio puts plates side by side with a fifth of the bed between them. */
export const PLATE_STRIDE = 1.2;

export interface PlacedPiece {
  /** 0-based plate number. */
  plate: number;
  /** Where the piece's front-left corner goes on its plate (mm from the plate's corner). */
  x: number;
  y: number;
}

export interface ArrangeOptions {
  /** Space between pieces (mm). */
  gap?: number;
  /** Space kept free along the edge (mm). */
  margin?: number;
  /** Width and depth of a front-left corner the printer cannot use (blockedCorner). */
  corner?: readonly [number, number] | undefined;
}

/**
 * Shelf packing of footprints [width, depth] in mm, tallest rows first, then each plate's pieces moved to its middle;
 * order of the result = order of the input.
 */
export function arrange(footprints: [number, number][], bed: Bed = P2S_BED, { gap = 6, margin = 8, corner }: ArrangeOptions = {}): PlacedPiece[] {
  const [bw, bd] = bedSize(bed);
  const order = footprints.map((f, i) => ({ f, i })).sort((a, b) => b.f[1] - a.f[1] || b.f[0] - a.f[0]);
  const out: PlacedPiece[] = new Array(footprints.length);
  // The blocked corner with some room for a brim.
  const [cx, cy] = corner ? [corner[0] + gap, corner[1] + gap] : [0, 0];
  /** Where a row can start at height y: right of the blocked corner, or else behind it. */
  const rowStart = (y: number, w: number): [number, number] => (y >= cy ? [margin, y] : cx + w <= bw - margin ? [cx, y] : [margin, cy]);
  let plate = 0;
  let next: [number, number] | undefined;
  let rowDepth = 0;
  const oversized: number[] = [];
  for (const { f, i } of order) {
    const [w, d] = f;
    const first = rowStart(margin, w);
    if (w > bw - 2 * margin || first[1] + d > bd - margin) {
      oversized.push(i); // too big for any plate: alone on its own, at the end
      continue;
    }
    let at = next ?? first;
    if (next && at[0] + w > bw - margin) {
      at = rowStart(at[1] + rowDepth + gap, w);
      rowDepth = 0;
    }
    if (at[1] + d > bd - margin) {
      plate++;
      at = first;
      rowDepth = 0;
    }
    out[i] = { plate, x: at[0], y: at[1] };
    next = [at[0] + w + gap, at[1]];
    rowDepth = Math.max(rowDepth, d);
  }
  const used = footprints.length > oversized.length ? plate + 1 : 0;
  oversized.forEach((i, k) => (out[i] = { plate: used + k, x: margin, y: margin }));
  for (let p = 0; p < used + oversized.length; p++) centre(out.filter((o) => o.plate === p), footprints.filter((_, i) => out[i]!.plate === p), [bw, bd], p < used ? [cx, cy] : [0, 0]);
  return out;
}

/** Moves the pieces of one plate together to its middle, but never into the blocked corner. */
function centre(pieces: PlacedPiece[], sizes: [number, number][], [bw, bd]: [number, number], [cx, cy]: [number, number]): void {
  const minX = Math.min(...pieces.map((p) => p.x)), maxX = Math.max(...pieces.map((p, i) => p.x + sizes[i]![0]));
  const minY = Math.min(...pieces.map((p) => p.y)), maxY = Math.max(...pieces.map((p, i) => p.y + sizes[i]![1]));
  let dx = (bw - minX - maxX) / 2;
  let dy = (bd - minY - maxY) / 2;
  // Away from the corner is always safe; towards it only when nothing ends up inside.
  if (pieces.some((p) => p.x + dx < cx && p.y + dy < cy)) [dx, dy] = [Math.max(0, dx), Math.max(0, dy)];
  for (const p of pieces) {
    p.x += dx;
    p.y += dy;
  }
}

/** Columns Bambu Studio uses for this many plates. */
export function plateColumns(plates: number): number {
  return Math.max(1, Math.ceil(Math.sqrt(plates)));
}

/** Offset of plate n in the 3MF's coordinates. */
export function plateOrigin(plate: number, plates: number, bed: Bed = P2S_BED): [number, number] {
  const cols = plateColumns(plates);
  const [bw, bd] = bedSize(bed);
  return [(plate % cols) * bw * PLATE_STRIDE, -Math.floor(plate / cols) * bd * PLATE_STRIDE || 0];
}

/** Moves a triangle soup so its footprint starts at (x, y) and it rests on z = 0. */
export function placeMesh(positions: Float32Array, x: number, y: number): IndexedMesh {
  const [min] = bounds(positions);
  const moved = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    moved[i] = positions[i]! - min[0] + x;
    moved[i + 1] = positions[i + 1]! - min[1] + y;
    moved[i + 2] = positions[i + 2]! - min[2];
  }
  return indexMesh({ positions: moved });
}

export function footprint(positions: Float32Array): [number, number] {
  const [min, max] = bounds(positions);
  return [max[0] - min[0], max[1] - min[1]];
}

function bounds(p: Float32Array): [[number, number, number], [number, number, number]] {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = p[i + k]!;
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  }
  return [min, max];
}
