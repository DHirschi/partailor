import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { snapToCorner } from "../src/viewer/snap";

// A camera looking straight down at the XY plane from z = 100.
const camera = new THREE.PerspectiveCamera(40, 1, 0.5, 1000);
camera.position.set(0, 0, 100);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const W = 400;

describe("snapToCorner", () => {
  // corner of a 10 mm square on the bed, plus a corner hidden far below it
  const positions = new Float32Array([10, 10, 0, -10, 10, 0, 10, 10, -50]);

  it("snaps a tap near a corner onto it", () => {
    expect(snapToCorner(positions, new THREE.Vector3(9.5, 9.6, 0), camera, W, W, 28)).toEqual([10, 10, 0]);
  });

  it("keeps the tapped point when no corner is near", () => {
    expect(snapToCorner(positions, new THREE.Vector3(0, 0, 0), camera, W, W, 28)).toEqual([0, 0, 0]);
  });

  it("ignores corners behind the surface", () => {
    const hidden = new Float32Array([10, 10, -50]);
    expect(snapToCorner(hidden, new THREE.Vector3(9.9, 9.9, 0), camera, W, W, 28)).toEqual([9.9, 9.9, 0]);
  });
});
