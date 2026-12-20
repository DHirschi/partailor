import * as THREE from "three";

/**
 * Moves a picked point onto the nearest mesh corner within a few screen pixels, so a finger can hit
 * corners and edge ends exactly. Corners behind the surface that was hit are skipped.
 */
export function snapToCorner(positions: Float32Array, hit: THREE.Vector3, camera: THREE.Camera, width: number, height: number, radiusPx: number): [number, number, number] {
  const camPos = camera.getWorldPosition(new THREE.Vector3());
  const hitDist = camPos.distanceTo(hit);
  const hitScreen = hit.clone().project(camera);
  const v = new THREE.Vector3();
  let best: [number, number, number] = [hit.x, hit.y, hit.z];
  let bestPx = radiusPx;
  for (let i = 0; i < positions.length; i += 3) {
    v.set(positions[i]!, positions[i + 1]!, positions[i + 2]!);
    if (camPos.distanceTo(v) > hitDist * 1.02 + 0.5) continue; // farther than the hit: likely hidden
    v.project(camera);
    const px = Math.hypot(((v.x - hitScreen.x) * width) / 2, ((v.y - hitScreen.y) * height) / 2);
    if (px < bestPx) {
      bestPx = px;
      best = [positions[i]!, positions[i + 1]!, positions[i + 2]!];
    }
  }
  return best;
}
