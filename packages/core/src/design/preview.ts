/**
 * Preview image of a rendered part for Claude: eight orthographic views in a
 * 4×2 grid, rasterized in software (no GPU) and encoded as PNG. Every face is
 * seen from straight on at least once, so holes on the back or underside show too.
 *
 *   row 1: isometric from front-right above | front | right | top
 *   row 2: isometric from back-left below   | back  | left  | bottom
 *
 * Every tile has a 10 mm background grid (darker every 50 mm) at the same scale,
 * so sizes are comparable between views. The build plate (lowest Z) is the
 * bottom edge in the front and side views.
 */
import { zlibSync } from "fflate";
import type { BoundingBox } from "../mesh.js";

type Vec = [number, number, number];

interface View {
  right: Vec;
  up: Vec;
  /** Points from the camera into the scene. */
  forward: Vec;
}

const norm = (v: Vec): Vec => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function lookFrom(eye: Vec): View {
  const forward = norm([-eye[0], -eye[1], -eye[2]]);
  const worldUp: Vec = Math.abs(forward[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1];
  const right = norm(cross(forward, worldUp));
  const up = cross(right, forward);
  return { right, up, forward };
}

const COLS = 4;
export const VIEWS: View[] = [
  lookFrom([1, -1.3, 1]), // isometric, matches the app's default camera
  lookFrom([0, -1, 0]), // front
  lookFrom([1, 0, 0]), // right
  lookFrom([0, 0, 1]), // top
  lookFrom([-1, 1.3, -1]), // isometric from the opposite corner
  lookFrom([0, 1, 0]), // back
  lookFrom([-1, 0, 0]), // left
  lookFrom([0, 0, -1]), // bottom
];

export const PREVIEW_DESCRIPTION =
  "Attached: preview image, 4×2 views. Top row: isometric from front-right above; front view (looking along +Y); " +
  "right-side view (looking along −X); top view (looking down, +X right, +Y up). Bottom row: isometric from " +
  "back-left below; back view (looking along −Y); left-side view (looking along +X); bottom view (looking up, +X left, " +
  "+Y up), i.e. the face on the print bed. Every face appears straight on in one view, so check holes and cut-outs " +
  "on all sides. Same scale in all views; background grid 10 mm, darker lines every 50 mm. Dark lines are edges.";

const PART: Vec = [249, 115, 22]; // orange, like the app
const BG = 250;

export function renderPreview(positions: Float32Array, bbox: BoundingBox, tile = 300): Uint8Array {
  const rows = Math.ceil(VIEWS.length / COLS);
  const width = tile * COLS;
  const height = tile * rows;
  const rgb = new Uint8Array(width * height * 3).fill(BG);
  const center: Vec = [
    (bbox.min[0] + bbox.max[0]) / 2,
    (bbox.min[1] + bbox.max[1]) / 2,
    (bbox.min[2] + bbox.max[2]) / 2,
  ];
  // One scale for all tiles: the largest projected extent fills 85 % of a tile.
  const corners: Vec[] = [];
  for (const x of [bbox.min[0], bbox.max[0]]) for (const y of [bbox.min[1], bbox.max[1]]) for (const z of [bbox.min[2], bbox.max[2]]) corners.push([x, y, z]);
  let extent = 1e-6;
  for (const v of VIEWS) {
    for (const axis of [v.right, v.up]) {
      const ps = corners.map((c) => dot(c, axis));
      extent = Math.max(extent, Math.max(...ps) - Math.min(...ps));
    }
  }
  const scale = (tile * 0.85) / extent;

  VIEWS.forEach((view, i) => {
    const ox = (i % COLS) * tile;
    const oy = Math.floor(i / COLS) * tile;
    drawTile(rgb, width, ox, oy, tile, positions, view, center, scale);
  });
  // tile separators
  const line = (x: number, y: number) => {
    const o = (y * width + x) * 3;
    rgb[o] = rgb[o + 1] = rgb[o + 2] = 160;
  };
  for (let c = 1; c < COLS; c++) for (let y = 0; y < height; y++) line(c * tile, y);
  for (let r = 1; r < rows; r++) for (let x = 0; x < width; x++) line(x, r * tile);
  return encodePng(rgb, width, height);
}

/**
 * One isometric view on a transparent background, for the library: parts saved without a browser (over MCP) have no
 * picture of the 3D view.
 */
export function renderThumbnail(positions: Float32Array, bbox: BoundingBox, size = 256): Uint8Array {
  const view = VIEWS[0]!;
  const big = size * 2; // drawn at twice the size, then averaged: smooth edges
  const range = (axis: Vec): [number, number] => {
    const at = [bbox.min[0], bbox.max[0]].flatMap((x) => [bbox.min[1], bbox.max[1]].flatMap((y) => [bbox.min[2], bbox.max[2]].map((z) => dot([x, y, z], axis))));
    return [Math.min(...at), Math.max(...at)];
  };
  const [r, u] = [range(view.right), range(view.up)];
  const scale = (big * 0.85) / Math.max(r[1] - r[0], u[1] - u[0], 1e-6);
  const center: Vec = [0, 1, 2].map((i) => (bbox.min[i]! + bbox.max[i]!) / 2) as Vec;
  const rgb = new Uint8Array(big * big * 3);
  const seen = drawTile(rgb, big, 0, 0, big, positions, view, center, scale);
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hits = [0, 1, big, big + 1].map((d) => 2 * y * big + 2 * x + d).filter((i) => seen[i]! >= 0);
      if (!hits.length) continue;
      const o = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) rgba[o + k] = hits.reduce((sum, i) => sum + rgb[i * 3 + k]!, 0) / hits.length;
      rgba[o + 3] = Math.round((255 * hits.length) / 4);
    }
  }
  return encodePng(rgba, size, size, 4);
}

/** Draws one view; returns the light per pixel, below 0 where the part is not. */
function drawTile(
  rgb: Uint8Array,
  stride: number,
  ox: number,
  oy: number,
  tile: number,
  positions: Float32Array,
  view: View,
  center: Vec,
  scale: number,
): Float32Array {
  const half = tile / 2;
  const cx = dot(center, view.right);
  const cy = dot(center, view.up);
  // background grid, aligned to world millimetres
  for (let py = 0; py < tile; py++) {
    for (let px = 0; px < tile; px++) {
      const wx = (px - half) / scale + cx;
      const wy = (half - py) / scale + cy;
      const px1 = 1 / scale;
      const on = (w: number, step: number) => Math.abs(w - Math.round(w / step) * step) < px1 * 0.5;
      const shade = on(wx, 50) || on(wy, 50) ? 205 : on(wx, 10) || on(wy, 10) ? 232 : BG;
      const o = ((oy + py) * stride + ox + px) * 3;
      rgb[o] = rgb[o + 1] = rgb[o + 2] = shade;
    }
  }

  const depth = new Float32Array(tile * tile).fill(Infinity);
  const light = new Float32Array(tile * tile).fill(-1);
  const lightDir = norm([
    -0.4 * view.right[0] + 0.6 * view.up[0] - view.forward[0],
    -0.4 * view.right[1] + 0.6 * view.up[1] - view.forward[1],
    -0.4 * view.right[2] + 0.6 * view.up[2] - view.forward[2],
  ]);

  const sx = new Float32Array(3);
  const sy = new Float32Array(3);
  const sz = new Float32Array(3);
  for (let t = 0; t + 8 < positions.length; t += 9) {
    for (let k = 0; k < 3; k++) {
      const p: Vec = [positions[t + 3 * k]!, positions[t + 3 * k + 1]!, positions[t + 3 * k + 2]!];
      sx[k] = (dot(p, view.right) - cx) * scale + half;
      sy[k] = half - (dot(p, view.up) - cy) * scale;
      sz[k] = dot(p, view.forward);
    }
    const a: Vec = [positions[t + 3]! - positions[t]!, positions[t + 4]! - positions[t + 1]!, positions[t + 5]! - positions[t + 2]!];
    const b: Vec = [positions[t + 6]! - positions[t]!, positions[t + 7]! - positions[t + 1]!, positions[t + 8]! - positions[t + 2]!];
    const n = norm(cross(a, b));
    const lit = 0.35 + 0.65 * Math.abs(dot(n, lightDir));

    const area = (sx[1]! - sx[0]!) * (sy[2]! - sy[0]!) - (sx[2]! - sx[0]!) * (sy[1]! - sy[0]!);
    if (Math.abs(area) < 1e-9) continue;
    const minX = Math.max(0, Math.floor(Math.min(sx[0]!, sx[1]!, sx[2]!)));
    const maxX = Math.min(tile - 1, Math.ceil(Math.max(sx[0]!, sx[1]!, sx[2]!)));
    const minY = Math.max(0, Math.floor(Math.min(sy[0]!, sy[1]!, sy[2]!)));
    const maxY = Math.min(tile - 1, Math.ceil(Math.max(sy[0]!, sy[1]!, sy[2]!)));
    for (let py = minY; py <= maxY; py++) {
      for (let px = minX; px <= maxX; px++) {
        const x = px + 0.5;
        const y = py + 0.5;
        const w0 = ((sx[1]! - x) * (sy[2]! - y) - (sx[2]! - x) * (sy[1]! - y)) / area;
        const w1 = ((sx[2]! - x) * (sy[0]! - y) - (sx[0]! - x) * (sy[2]! - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
        const z = w0 * sz[0]! + w1 * sz[1]! + w2 * sz[2]!;
        const idx = py * tile + px;
        if (z < depth[idx]!) {
          depth[idx] = z;
          light[idx] = lit;
        }
      }
    }
  }

  // shade, then darken silhouettes, depth jumps and creases so features read clearly
  const depthJump = 1.5; // mm
  for (let py = 0; py < tile; py++) {
    for (let px = 0; px < tile; px++) {
      const idx = py * tile + px;
      const l = light[idx]!;
      if (l < 0) continue;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
        const nx = px + dx;
        const ny = py + dy;
        if (nx < 0 || ny < 0 || nx >= tile || ny >= tile) continue;
        const j = ny * tile + nx;
        if (light[j]! < 0 || depth[j]! - depth[idx]! > depthJump || Math.abs(light[j]! - l) > 0.12) {
          edge = true;
          break;
        }
      }
      const f = edge ? l * 0.45 : l;
      const o = ((oy + py) * stride + ox + px) * 3;
      rgb[o] = Math.min(255, PART[0] * f);
      rgb[o + 1] = Math.min(255, PART[1] * f);
      rgb[o + 2] = Math.min(255, PART[2] * f);
    }
  }
  return light;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const concat = (parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};

const u32 = (n: number) => {
  const b = new Uint8Array(4);
  new DataView(b.buffer).setUint32(0, n >>> 0);
  return b;
};

/** PNG (RGB or RGBA, 8 bit) without Node's Buffer or zlib, so it also runs in the browser. */
export function encodePng(pixels: Uint8Array, width: number, height: number, channels: 3 | 4 = 3): Uint8Array {
  const row = width * channels;
  const raw = new Uint8Array((row + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (row + 1)] = 0; // filter: none
    raw.set(pixels.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  }
  const chunk = (type: string, data: Uint8Array) => {
    const td = concat([new TextEncoder().encode(type), data]);
    return concat([u32(data.length), td, u32(crc32(td))]);
  };
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr[8] = 8; // bit depth
  ihdr[9] = channels === 4 ? 6 : 2; // colour type: RGBA or RGB
  return concat([
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlibSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ]);
}
