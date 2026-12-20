import * as THREE from "three";

export type Axis = 0 | 1 | 2;

/**
 * The clipping plane of a section and where it cuts. X and Z keep what lies at or below `at`; Y keeps what
 * lies behind it, so the cut face looks towards the default camera (which views from the front, -Y).
 *
 * The plane sits a hair beyond `at` on the kept side: a face that lies exactly in the cut (the top face at
 * the slider's maximum, the bottom face at its minimum, any flat face at a round height) would otherwise be
 * clipped pixel by pixel by rounding noise and show as stripes and speckles.
 */
export function sectionCut(axis: Axis, at: number, size: number): { plane: THREE.Plane; c: number } {
  const normal = new THREE.Vector3();
  if (axis === 1) {
    const c = at - sectionMargin(size);
    normal.setComponent(axis, 1);
    return { plane: new THREE.Plane(normal, -c), c };
  }
  const c = at + sectionMargin(size);
  normal.setComponent(axis, -1);
  return { plane: new THREE.Plane(normal, c), c };
}

/** The clipping plane alone. */
export const sectionPlane = (axis: Axis, at: number, size: number): THREE.Plane => sectionCut(axis, at, size).plane;

/** Far above the rounding noise of the shader, far below what shows on screen or matters for a fit. */
export function sectionMargin(size: number): number {
  return Math.max(0.005, size * 1e-4);
}
