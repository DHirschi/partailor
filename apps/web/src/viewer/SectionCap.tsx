import { lineWidth, type Nozzle, type PrintSettings } from "@partailor/core";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { planeAxes, type Axis, type CapRegions, type Shape2 } from "./sectionCap";

/** Walls and skins, the gaps of the infill, and its lines: darker tones of the part's orange. */
const SOLID = "#9a3412";
const GAP = "#2b1208";
const LINE = "#f97316";

const PATTERN_IDS: Record<string, number> = { hatch: 0, grid: 1, gyroid: 2, cubic: 3, honeycomb: 4, lightning: 5 };

/**
 * The spacing of the infill lines for a density, so the drawn lines cover about that share of the face
 * (grid: two line sets; cubic: three plane sets; gyroid: surface per volume about 3.1 / period).
 */
export function patternScale(pattern: string, infill: number, line: number): number {
  const d = Math.max(0.02, infill / 100);
  switch (pattern) {
    case "grid":
      return (2 * line) / d;
    case "cubic":
      return (3 * line) / d;
    case "gyroid":
      return (3.1 * line) / d;
    case "honeycomb":
      return (2 * line) / (Math.sqrt(3) * d); // side of a hexagon
    case "lightning":
      return (6 * line) / d; // only hinted at: sparse lines
    default:
      return 1.2;
  }
}

const VERTEX = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAGMENT = /* glsl */ `
uniform int pattern;
uniform float scale;
uniform float width;
uniform vec3 gapColor;
uniform vec3 lineColor;
varying vec3 vWorld;

// Distance (mm) to the nearest of the parallel planes dot(p, n) = k * s.
float planes(vec3 p, vec3 n, float s) {
  float t = dot(p, n) / s;
  return abs(fract(t + 0.5) - 0.5) * s;
}

float hexDist(vec2 p, float side) {
  // Distance to the edges of a hexagon grid with the given side length.
  vec2 r = vec2(1.0, 1.7320508);
  vec2 h = r * 0.5;
  vec2 q = p / (side * 1.7320508);
  vec2 a = mod(q, r) - h;
  vec2 b = mod(q - h, r) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 k = abs(g);
  float edge = 0.5 - max(dot(k, normalize(vec2(1.0, 1.7320508))), k.x);
  return edge * side * 1.7320508;
}

void main() {
  vec3 p = vWorld;
  float d;
  if (pattern == 1) {
    d = min(planes(p, vec3(0.70710678, 0.70710678, 0.0), scale), planes(p, vec3(0.70710678, -0.70710678, 0.0), scale));
  } else if (pattern == 2) {
    float k = 6.2831853 / scale;
    vec3 q = p * k;
    float f = sin(q.x) * cos(q.y) + sin(q.y) * cos(q.z) + sin(q.z) * cos(q.x);
    vec3 g = k * vec3(
      cos(q.x) * cos(q.y) - sin(q.z) * sin(q.x),
      cos(q.y) * cos(q.z) - sin(q.x) * sin(q.y),
      cos(q.z) * cos(q.x) - sin(q.y) * sin(q.z));
    d = abs(f) / max(length(g), 1e-4);
  } else if (pattern == 3) {
    // A cube standing on a corner: three plane sets around the vertical diagonal.
    d = min(min(
      planes(p, vec3(0.81649658, 0.0, 0.57735027), scale),
      planes(p, vec3(-0.40824829, 0.70710678, 0.57735027), scale)),
      planes(p, vec3(-0.40824829, -0.70710678, 0.57735027), scale));
  } else if (pattern == 4) {
    d = hexDist(p.xy, scale);
  } else if (pattern == 5) {
    d = planes(p, vec3(0.70710678, 0.70710678, 0.0), scale);
  } else {
    d = planes(p, normalize(vec3(1.0, 1.0, 1.0)), scale);
  }
  float aa = fwidth(d);
  float line = 1.0 - smoothstep(width * 0.5 - aa, width * 0.5 + aa, d);
  gl_FragColor = vec4(mix(gapColor, lineColor, line), 1.0);
}`;

/** Triangles of 2D shapes, placed in the cut plane at `c`. */
function capGeometry(shapes: Shape2[], axis: Axis, c: number): THREE.BufferGeometry | undefined {
  if (shapes.length === 0) return undefined;
  const [ua, va] = planeAxes(axis);
  const threeShapes = shapes.map((s) => {
    const shape = new THREE.Shape(s.outer.map(([u, v]) => new THREE.Vector2(u, v)));
    shape.holes.push(...s.holes.map((h) => new THREE.Path(h.map(([u, v]) => new THREE.Vector2(u, v)))));
    return shape;
  });
  const flat = new THREE.ShapeGeometry(threeShapes);
  const src = flat.getAttribute("position");
  const pos = new Float32Array(src.count * 3);
  for (let i = 0; i < src.count; i++) {
    pos[i * 3 + ua] = src.getX(i);
    pos[i * 3 + va] = src.getY(i);
    pos[i * 3 + axis] = c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (flat.index) g.setIndex(flat.index.clone());
  flat.dispose();
  return g;
}

/**
 * The cut face: walls and skins solid, the sparse part with the infill pattern of the print settings.
 * Without settings the whole face is hatched.
 */
export function SectionCap({ regions, axis, c, print, nozzle }: { regions: CapRegions; axis: Axis; c: number; print?: PrintSettings; nozzle?: Nozzle }) {
  const line = lineWidth(nozzle);
  const hatched = !print;
  const solid = useMemo(() => capGeometry(hatched ? [] : regions.solid, axis, c), [regions, axis, c, hatched]);
  const sparse = useMemo(() => capGeometry(hatched ? regions.solid : regions.sparse, axis, c), [regions, axis, c, hatched]);
  useEffect(() => () => solid?.dispose(), [solid]);
  useEffect(() => () => sparse?.dispose(), [sparse]);

  const pattern = hatched ? "hatch" : print.infill <= 0 ? "none" : print.pattern;
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
        uniforms: {
          pattern: { value: PATTERN_IDS[pattern] ?? -1 },
          scale: { value: patternScale(pattern, print?.infill ?? 0, line) },
          // An empty pattern (0 %) draws no lines at all.
          width: { value: pattern === "none" ? 0 : hatched ? 0.35 : line },
          gapColor: { value: new THREE.Color(hatched ? SOLID : GAP) },
          lineColor: { value: new THREE.Color(hatched ? "#c2410c" : LINE) },
        },
      }),
    [pattern, print?.infill, hatched, line],
  );
  useEffect(() => () => material.dispose(), [material]);

  return (
    <group>
      {solid && (
        <mesh geometry={solid} raycast={() => null}>
          <meshBasicMaterial color={SOLID} side={THREE.DoubleSide} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
        </mesh>
      )}
      {sparse && <mesh geometry={sparse} material={material} raycast={() => null} />}
    </group>
  );
}
