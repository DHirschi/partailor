import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { sectionMargin, sectionPlane } from "./section";

describe("sectionPlane", () => {
  it("keeps a face that lies exactly in the cut", () => {
    const plane = sectionPlane(2, 35, 50);
    expect(plane.distanceToPoint(new THREE.Vector3(3, 4, 35))).toBeGreaterThan(1e-3);
  });

  it("clips what lies clearly above the cut", () => {
    const plane = sectionPlane(0, 10, 50);
    expect(plane.distanceToPoint(new THREE.Vector3(10.1, 0, 0))).toBeLessThan(0);
    expect(plane.distanceToPoint(new THREE.Vector3(9.9, 0, 0))).toBeGreaterThan(0);
  });

  it("keeps what lies behind a Y cut, so the cut face looks to the front", () => {
    const plane = sectionPlane(1, 10, 50);
    expect(plane.distanceToPoint(new THREE.Vector3(0, 10, 0))).toBeGreaterThan(1e-3);
    expect(plane.distanceToPoint(new THREE.Vector3(0, 9.9, 0))).toBeLessThan(0);
  });

  it("stays well below the slider step", () => {
    expect(sectionMargin(10)).toBeLessThan(0.01);
    expect(sectionMargin(300)).toBeLessThan(0.05);
  });
});
