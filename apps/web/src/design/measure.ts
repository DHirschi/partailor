/** Measuring on a photo: a reference of known length sets the scale, then any two points give a length. */

export interface Point {
  x: number;
  y: number;
}

/** Long side of an ID-1 card (bank or credit card), ISO/IEC 7810. */
export const CARD_MM = 85.6;

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Millimetres per image pixel, or undefined while the reference is too short to be useful. */
export function mmPerPixel(a: Point, b: Point, referenceMm: number): number | undefined {
  const px = distance(a, b);
  if (!(referenceMm > 0) || px < 10) return undefined;
  return referenceMm / px;
}

/** A measured length in mm, rounded to 0.1 mm. */
export function measuredMm(a: Point, b: Point, scale: number): number {
  return Math.round(distance(a, b) * scale * 10) / 10;
}

/**
 * How exact a measurement can be: one pixel of tapping error at each end of both the reference and the measured
 * line, in mm (rounded up to 0.1 mm).
 */
export function uncertaintyMm(refPx: number, linePx: number, scale: number): number {
  const rel = 2 / refPx + 2 / Math.max(linePx, 1);
  return Math.ceil(linePx * scale * rel * 10) / 10;
}

/** Image coordinates of a pointer position on an element showing the whole image (object-fit: contain). */
export function toImage(clientX: number, clientY: number, box: DOMRect, natural: { w: number; h: number }): Point {
  const scale = Math.min(box.width / natural.w, box.height / natural.h);
  const offX = (box.width - natural.w * scale) / 2;
  const offY = (box.height - natural.h * scale) / 2;
  const x = (clientX - box.left - offX) / scale;
  const y = (clientY - box.top - offY) / scale;
  return { x: Math.min(natural.w, Math.max(0, x)), y: Math.min(natural.h, Math.max(0, y)) };
}
