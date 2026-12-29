import { faceDown, featureGroup, noticeable, overhangs, quarterTurn, STL_FEATURE_KINDS, thinWalls, type Mat3, type BoundingBox, type StlFeature, type StlFeatureKind, type PrintSettings, minWall, type Nozzle, holeInUse, sameHoles, stlHole, type RoundHole, type StlHole } from "@partailor/core";
import { Bounds, Grid, Html, Line, OrbitControls, useBounds } from "@react-three/drei";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { sectionCut, type Axis } from "../section";
import { rangeFill } from "./rangeFill";
import { SectionCap } from "../viewer/SectionCap";
import { sectionRegions } from "../viewer/sectionCap";
import { useTheme, type Theme } from "../theme";
import { turnView } from "../viewer/keys";
import { snapToCorner } from "../viewer/snap";
import { fixed } from "../num";
import { Icon } from "./Icon";

THREE.Object3D.DEFAULT_UP.set(0, 0, 1); // OpenSCAD and slicers are Z-up

interface Props {
  positions: Float32Array | undefined;
  bbox: BoundingBox | undefined;
  /** Receives the WebGL canvas, e.g. to take a thumbnail. */
  onCanvas?: (canvas: HTMLCanvasElement) => void;
  /** Changes when another part is loaded: the view goes back to the default angle. */
  viewKey?: number | string;
  /** An adapted STL: features are added by tapping its surface. */
  features?: FeatureTools;
  /** The part's print settings: the section shows walls, skins and infill as printed. */
  print?: PrintSettings;
  /** The nozzle it is printed with: how wide a line is, and which walls are thin. */
  nozzle?: Nozzle;
  /** A calibration piece is shown instead of the part. */
  testPiece?: boolean;
  /** Shows a build plate of this width and depth (mm) under the model, from (0, 0): the plate preview. */
  bed?: [number, number];
  /** The chosen printer's plate (width, depth in mm): the grid under a single part has this size, centred under it. */
  plate?: [number, number];
}

/** The last section per axis, and the axis last used: kept while the app is open, across renders and closing the panel. */
const remembered: { axis: Axis; at: Partial<Record<Axis, number>> } = { axis: 2, at: {} };

export interface FeatureTools {
  list: StlFeature[];
  /** False when the code was edited by hand: features can no longer be added or removed here. */
  editable: boolean;
  onAdd: (f: Omit<StlFeature, "n" | "sizes">) => void;
  onRemove: (f: StlFeature) => void;
  /** The round holes the imported model already has; undefined while they are looked for. */
  holes: RoundHole[] | undefined;
  /** Holes to mark, as the fit check asks about them. */
  marked: RoundHole[] | undefined;
  /** Changes further holes of the model together with this feature's. */
  onMoreHoles: (f: StlFeature, holes: StlHole[]) => void;
  /** Rotates the model (and its features). */
  onOrient: (m: Mat3) => void;
}

const DEFAULT_VIEW: Vec = [120, -160, 120];

type Vec = [number, number, number];
/** Scene colours per theme: the dark one keeps the orange part and the lines readable on a dark floor. */
const SCENE = {
  light: { background: "#f5f5f4", ground: "#a8a29e", cell: "#d6d3d1", section: "#a8a29e", dim: "#0f766e", measure: "#1d4ed8" },
  dark: { background: "#1c1917", ground: "#57534e", cell: "#3a3532", section: "#57534e", dim: "#2dd4bf", measure: "#60a5fa" },
} satisfies Record<Theme, Record<string, string>>;
const PART = "#f97316";
const OVERHANG = "#dc2626";
const THIN = "#7c3aed";

export function Viewer({ positions, bbox, onCanvas, viewKey = 0, features, print, nozzle, bed, plate, testPiece }: Props) {
  const { t, i18n } = useTranslation();
  const [placing, setPlacing] = useState<StlFeatureKind | null>(null);
  const [orienting, setOrienting] = useState(false);
  const allHoles = placing && features?.editable ? features.holes : undefined;
  const list = features?.list;
  const freeHoles = useMemo(() => (allHoles && list ? allHoles.filter((h) => !holeInUse(h, list)) : []), [allHoles, list]);
  // Leaving an adapted STL ends placing and orienting.
  useEffect(() => {
    if (!features) {
      setPlacing(null);
      setOrienting(false);
    }
  }, [features]);
  const mm = (n: number, digits = 1) => `${n.toFixed(digits).replace(".", t("print.decimal"))} mm`;
  const [dims, setDims] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const [points, setPoints] = useState<Vec[]>([]);
  /** The check panel: a section plane and the overhang and thin-wall colours. */
  const [checking, setChecking] = useState(false);
  const [section, setSectionState] = useState<{ axis: Axis; at: number } | null>(null);
  const setSection = (next: { axis: Axis; at: number } | null) => {
    if (next) {
      remembered.axis = next.axis;
      remembered.at[next.axis] = next.at;
    }
    setSectionState(next);
  };
  const [showOverhangs, setShowOverhangs] = useState(false);
  const [showThin, setShowThin] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const activeTool = placing
    ? t("viewer.feature")
    : orienting
      ? t("viewer.orient")
      : measuring
        ? t("viewer.measure")
        : checking
          ? t("viewer.check")
          : dims
            ? t("viewer.dims")
            : undefined;
  const closeChecks = () => {
    setChecking(false);
    setSection(null);
    setShowOverhangs(false);
    setShowThin(false);
  };
  // A section left open from the part would hide the numbers on the test piece.
  useEffect(() => {
    if (testPiece) closeChecks();
  }, [testPiece]);

  const geometry = useMemo(() => {
    if (!positions || positions.length === 0) return undefined;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.computeVertexNormals();
    return g;
  }, [positions]);

  useEffect(() => () => geometry?.dispose(), [geometry]);

  const over = useMemo(() => (showOverhangs && positions ? noticeable(overhangs(positions), 5) : undefined), [showOverhangs, positions]);
  const thin = useMemo(() => (showThin && positions ? noticeable(thinWalls(positions, minWall(nozzle)), 0.5) : undefined), [showThin, positions, nozzle]);
  const coloured = !!(over || thin);
  useEffect(() => {
    if (!geometry) return;
    if (!over && !thin) {
      geometry.deleteAttribute("color");
      return;
    }
    const n = geometry.getAttribute("position").count / 3;
    const colors = new Float32Array(n * 9);
    const part = new THREE.Color(PART), red = new THREE.Color(OVERHANG), violet = new THREE.Color(THIN);
    for (let t = 0; t < n; t++) {
      const c = thin?.flags[t] ? violet : over?.flags[t] ? red : part;
      for (let k = 0; k < 3; k++) colors.set([c.r, c.g, c.b], t * 9 + k * 3);
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }, [geometry, over, thin]);

  // The section: where it cuts and which side stays (see sectionCut).
  const cut = useMemo(() => (section ? sectionCut(section.axis, section.at, bbox ? Math.hypot(...bbox.size) : 50) : undefined), [section, bbox]);
  const plane = cut?.plane;
  const planes = useMemo(() => (plane ? [plane] : []), [plane]);
  const sectionRange = (axis: Axis): [number, number] => (bbox ? [bbox.min[axis], bbox.max[axis]] : [0, 0]);
  const middle = (axis: Axis) => {
    const [lo, hi] = sectionRange(axis);
    return Math.round(((lo + hi) / 2) * 10) / 10;
  };
  /** Where a section on `axis` starts: where it was last, kept inside the part, else the middle. */
  const startAt = (axis: Axis) => {
    const [lo, hi] = sectionRange(axis);
    const last = remembered.at[axis];
    return last === undefined ? middle(axis) : Math.min(hi, Math.max(lo, last));
  };
  // A part of another size: keep the cut inside it.
  useEffect(() => {
    if (!section || !bbox) return;
    const [lo, hi] = [bbox.min[section.axis], bbox.max[section.axis]];
    if (section.at < lo || section.at > hi) setSectionState({ ...section, at: Math.min(hi, Math.max(lo, section.at)) });
  }, [bbox, section]);
  const capRegions = useMemo(
    () => (cut && section && positions ? sectionRegions(positions, section.axis, cut.c, print, nozzle) : undefined),
    [cut, section, positions, print],
  );
  // Picked points belong to the old shape.
  useEffect(() => setPoints([]), [geometry]);

  function pick(e: ThreeEvent<MouseEvent>) {
    const touch = (e.nativeEvent as PointerEvent).pointerType !== "mouse";
    if (e.delta > (touch ? 12 : 6)) return; // a drag turns the view, it does not pick
    // Behind a section plane the surface is hidden: take the first hit on the visible side.
    const hit = plane ? e.intersections.find((h) => h.object === e.object && plane.distanceToPoint(h.point) >= -1e-4) : e;
    if (!hit) return;
    if (orienting && features?.editable && hit.face) {
      e.stopPropagation();
      features.onOrient(faceDown([hit.face.normal.x, hit.face.normal.y, hit.face.normal.z]));
      return;
    }
    if (placing && features?.editable && hit.face) {
      e.stopPropagation();
      features.onAdd({ kind: placing, ...surfacePoint(e.object as THREE.Mesh, hit.point, hit.face.normal) });
      return;
    }
    if (!measuring) return;
    e.stopPropagation();
    const canvas = e.nativeEvent.target as HTMLElement;
    const p = positions
      ? snapToCorner(positions, hit.point, e.camera, canvas.clientWidth, canvas.clientHeight, touch ? 28 : 12)
      : ([hit.point.x, hit.point.y, hit.point.z] as Vec);
    setPoints((prev) => (prev.length >= 2 ? [p] : [...prev, p]));
  }

  function pickHole(e: ThreeEvent<MouseEvent>, hole: RoundHole, end: 0 | 1) {
    if (!placing || !features || e.delta > ((e.nativeEvent as PointerEvent).pointerType !== "mouse" ? 12 : 6)) return;
    e.stopPropagation();
    const h = stlHole(hole, end);
    features.onAdd({ kind: placing, pos: h.pos, dir: h.dir, holes: [h] });
  }

  const [a, b] = points;
  const delta = a && b ? ([b[0] - a[0], b[1] - a[1], b[2] - a[2]] as Vec) : undefined;
  const distance = delta ? Math.hypot(...delta) : undefined;

  const scene = SCENE[useTheme()];
  const keys = useRef<((key: string) => boolean) | undefined>(undefined);

  return (
    <>
    <Canvas
      // A part of the page one can walk to and use by keyboard; the canvas itself says nothing to a screen reader.
      role="application"
      aria-label={bbox ? t("viewer.name", { size: bbox.size.map((n) => fixed(n, 1)).join(" × ") }) : t("viewer.nameEmpty")}
      aria-description={t("viewer.keys")}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
        if (keys.current?.(e.key)) e.preventDefault();
      }}
      camera={{ position: DEFAULT_VIEW, fov: 40, near: 0.5, far: 5000 }} dpr={[1, 2]}
      gl={{ preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.localClippingEnabled = true;
        onCanvas?.(gl.domElement);
      }}
    >
      <color attach="background" args={[scene.background]} />
      <hemisphereLight args={["#ffffff", scene.ground, 1.6]} />
      <directionalLight position={[80, -120, 200]} intensity={1.8} />
      <directionalLight position={[-120, 100, 60]} intensity={0.6} />
      {bed || plate ? (
        // The printer's plate: the grid ends at its edge, so it shows how much room the part takes.
        <PlateGrid size={bed ?? plate!} center={bed ? [bed[0] / 2, bed[1] / 2] : bbox ? [(bbox.min[0] + bbox.max[0]) / 2, (bbox.min[1] + bbox.max[1]) / 2] : [0, 0]} cell={scene.cell} section={scene.section} />
      ) : (
        <Grid
          rotation={[Math.PI / 2, 0, 0]}
          infiniteGrid
          cellSize={10}
          sectionSize={50}
          cellColor={scene.cell}
          sectionColor={scene.section}
          fadeDistance={600}
        />
      )}
      {/* The fit uses the longest side; seen from a corner a plate is as wide as its diagonal. */}
      <Bounds margin={bed ? 1.5 : 1.4}>
        {bed && <BuildPlate size={bed} color={scene.section} />}
        {geometry && (
          <>
            <mesh geometry={geometry} onClick={pick}>
              {/* A new material when the colouring changes: three.js compiles vertex colours into the shader. */}
              <meshStandardMaterial key={coloured ? "c" : "p"} color={coloured ? "#ffffff" : PART} vertexColors={coloured} roughness={0.55} metalness={0.05} flatShading clippingPlanes={planes} />
            </mesh>
            {plane && (
              // The inside, seen through the cut, in a dark tone (under the cut face, and where it has gaps).
              <mesh geometry={geometry} raycast={() => null}>
                <meshBasicMaterial color="#7c2d12" side={THREE.BackSide} clippingPlanes={planes} />
              </mesh>
            )}
            {cut && section && capRegions && <SectionCap regions={capRegions} axis={section.axis} c={cut.c} {...(print ? { print } : {})} {...(nozzle ? { nozzle } : {})} />}
            <FitOnResize bbox={bbox} viewKey={viewKey} />
          </>
        )}
      </Bounds>
      {placing && freeHoles.flatMap((h, i) => ([0, 1] as const).filter((end) => h.ends[end].open).map((end) => <HoleMark key={`${i}-${end}`} hole={h} end={end} color={scene.measure} onPick={(e) => pickHole(e, h, end)} />))}
      {!placing && features?.marked?.flatMap((h, i) => ([0, 1] as const).filter((end) => h.ends[end].open).map((end) => <HoleMark key={`m${i}-${end}`} hole={h} end={end} color={scene.measure} />))}
      {dims && bbox && <Dimensions bbox={bbox} label={(n) => mm(n)} color={scene.dim} />}
      {points.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[Math.max(0.6, (bbox ? Math.hypot(...bbox.size) : 50) / 70), 16, 12]} />
          <meshBasicMaterial color={scene.measure} depthTest={false} />
        </mesh>
      ))}
      {a && b && distance !== undefined && (
        <>
          <Line points={[a, b]} color={scene.measure} lineWidth={2.5} depthTest={false} />
          <Html position={[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]} center zIndexRange={[5, 0]}>
            <div className="dim-label measure-label">{mm(distance)}</div>
          </Html>
        </>
      )}
      <OrbitControls makeDefault />
      <ViewKeys handler={keys} />
    </Canvas>
    <p className="view-keys" aria-hidden="true">{t("viewer.keys")}</p>
    {geometry && (
      <div className="viewer-tools">
        {/* Phone: one button opens the list of tools, so more of the model stays visible. */}
        <button className={`tools-toggle${activeTool ? " active" : ""}`} aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)} data-testid="tools-toggle">
          {activeTool ?? t("viewer.tools")} <Icon name="chevronDown" size={14} />
        </button>
        <div className={`tool-buttons${menuOpen ? " open" : ""}`} onClick={() => setMenuOpen(false)}>
        <button className={dims ? "active" : ""} aria-pressed={dims} onClick={() => setDims(!dims)} data-testid="tool-dims">
          {t("viewer.dims")}
        </button>
        {features && (
          <button
            className={placing ? "active" : ""}
            aria-pressed={!!placing}
            onClick={() => {
              setPlacing(placing ? null : "hole");
              setOrienting(false);
              setMeasuring(false);
              closeChecks();
              setPoints([]);
            }}
            data-testid="tool-feature"
          >
            {t("viewer.feature")}
          </button>
        )}
        {features && (
          <button
            className={orienting ? "active" : ""}
            aria-pressed={orienting}
            onClick={() => {
              setOrienting(!orienting);
              setPlacing(null);
              setMeasuring(false);
              setPoints([]);
              closeChecks();
            }}
            data-testid="tool-orient"
          >
            {t("viewer.orient")}
          </button>
        )}
        <button
          className={measuring ? "active" : ""}
          aria-pressed={measuring}
          onClick={() => {
            setMeasuring(!measuring);
            setPlacing(null);
            setOrienting(false);
            closeChecks();
            setPoints([]);
          }}
          data-testid="tool-measure"
        >
          {t("viewer.measure")}
        </button>
        <button
          className={checking ? "active" : ""}
          aria-pressed={checking}
          onClick={() => {
            if (checking) closeChecks();
            else {
              setChecking(true);
              setMeasuring(false);
              setPlacing(null);
              setOrienting(false);
              setPoints([]);
            }
          }}
          data-testid="tool-check"
        >
          {t("viewer.check")}
        </button>
        </div>
        {checking && (
          <div className="measure-readout feature-readout" data-testid="check-readout">
            <div className="feature-kinds">
              <button className={section ? "active" : ""} aria-pressed={!!section} onClick={() => setSection(section ? null : { axis: remembered.axis, at: startAt(remembered.axis) })} data-testid="check-section">
                {t("viewer.section")}
              </button>
              <button className={showOverhangs ? "active" : ""} aria-pressed={showOverhangs} onClick={() => setShowOverhangs(!showOverhangs)} data-testid="check-overhangs">
                {t("viewer.overhangs")}
              </button>
              <button className={showThin ? "active" : ""} aria-pressed={showThin} onClick={() => setShowThin(!showThin)} data-testid="check-thin">
                {t("viewer.thin")}
              </button>
            </div>
            {section && (
              <div className="section-controls">
                <div className="feature-kinds" role="radiogroup" aria-label={t("viewer.section")}>
                  {([0, 1, 2] as Axis[]).map((axis) => (
                    <button key={axis} role="radio" aria-checked={section.axis === axis} className={section.axis === axis ? "active" : ""} onClick={() => setSection({ axis, at: startAt(axis) })} data-testid={`section-axis-${"xyz"[axis]}`}>
                      {"XYZ"[axis]}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  aria-label={t("viewer.sectionAt")}
                  style={rangeFill(section.at, ...sectionRange(section.axis))}
                  min={sectionRange(section.axis)[0]}
                  max={sectionRange(section.axis)[1]}
                  step={0.1}
                  value={section.at}
                  onChange={(e) => setSection({ ...section, at: Number(e.target.value) })}
                  data-testid="section-slider"
                />
                <span>{"XYZ"[section.axis]} = {mm(section.at)}</span>
              </div>
            )}
            {over && (
              <span data-testid="overhang-result">
                <i className="swatch" style={{ background: OVERHANG }} />
                {over.count ? t("viewer.overhangArea", { area: (over.area / 100).toFixed(1).replace(".", t("print.decimal")) }) : t("viewer.noOverhangs")}
              </span>
            )}
            {thin && (
              <span data-testid="thin-result">
                <i className="swatch" style={{ background: THIN }} />
                {thin.count ? t("viewer.thinArea", { area: Math.round(thin.area), min: fixed(minWall(nozzle), 1) }) : t("viewer.noThin")}
              </span>
            )}
          </div>
        )}
        {orienting && features && (
          <div className="measure-readout feature-readout" data-testid="orient-readout">
            {features.editable ? (
              <>
                <span>{t("viewer.orientTap")}</span>
                <div className="feature-kinds">
                  {([0, 1, 2] as const).map((axis) => (
                    <button key={axis} onClick={() => features.onOrient(quarterTurn(axis))} data-testid={`orient-${"xyz"[axis]}`}>
                      <Icon name="rotate" size={14} /> {"XYZ"[axis]} 90°
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <span>{t("viewer.featureEdited")}</span>
            )}
          </div>
        )}
        {placing && features && (
          <div className="measure-readout feature-readout" data-testid="feature-readout">
            {features.editable ? (
              <>
                <div className="feature-kinds" role="radiogroup" aria-label={t("viewer.feature")}>
                  {STL_FEATURE_KINDS.map((k) => (
                    <button key={k} role="radio" aria-checked={placing === k} className={placing === k ? "active" : ""} onClick={() => setPlacing(k)} data-testid={`feature-kind-${k}`}>
                      {t(`viewer.kinds.${k}`)}
                    </button>
                  ))}
                </div>
                {/* One line: on a phone every further one covers the part to tap on. */}
                {freeHoles.length > 0 ? (
                  <span data-testid="holes-found"><i className="swatch" style={{ background: scene.measure }} />{t("viewer.holesFound")}</span>
                ) : (
                  <span>{t(allHoles ? `viewer.featureTap.${placing}` : "viewer.holesSearch")}</span>
                )}
                {features.list.length > 0 && (
                  <ul className="feature-list">
                    {features.list.map((f) => {
                      const more = allHoles ? sameHoles(f, allHoles, features.list) : [];
                      return (
                      <li key={`${f.kind}${f.n}`}>
                        {featureGroup(f, i18n.language)}
                        {f.holes && f.holes.length > 1 && <span>×{f.holes.length}</span>}
                        {f.holes && <span className="muted hole-was">{t("viewer.holeWas", { d: fixed(f.holes[0]!.d, 1) })}</span>}
                        {f.holes?.some((h) => !h.fill) && <span className="muted">{t("viewer.holeWider")}</span>}
                        {more.length > 0 && (
                          <button className="more-holes" onClick={() => features.onMoreHoles(f, more)} data-testid={`feature-same-${f.kind}${f.n}`}>
                            {t("viewer.holesSame", { count: more.length + f.holes!.length })}
                          </button>
                        )}
                        <button className="link" onClick={() => features.onRemove(f)} aria-label={t("viewer.featureRemove", { name: featureGroup(f, i18n.language) })} data-testid={`feature-remove-${f.kind}${f.n}`}>
                          <Icon name="x" size={14} />
                        </button>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </>
            ) : (
              <span>{t("viewer.featureEdited")}</span>
            )}
          </div>
        )}
        {measuring && (
          <div className="measure-readout" data-testid="measure-readout">
            {delta && distance !== undefined ? (
              <>
                <strong>{mm(distance, 2)}</strong>
                <span className="muted">
                  X {mm(Math.abs(delta[0]))} · Y {mm(Math.abs(delta[1]))} · Z {mm(Math.abs(delta[2]))}
                </span>
              </>
            ) : (
              <span>{t(points.length === 1 ? "viewer.measureSecond" : "viewer.measureFirst")}</span>
            )}
          </div>
        )}
      </div>
    )}
    </>
  );
}

/**
 * The tapped point, the outward normal of the triangle there, and how much material lies behind it along that
 * normal (where a ray into the part comes out again), so a through hole can go exactly through.
 */
function surfacePoint(mesh: THREE.Mesh, point: THREE.Vector3, normal: THREE.Vector3): { pos: Vec; dir: Vec; thickness?: number } {
  const n = normal.clone().normalize();
  const material = mesh.material as THREE.Material;
  const side = material.side;
  material.side = THREE.DoubleSide; // the exit is a back face
  const ray = new THREE.Raycaster(point.clone().addScaledVector(n, -0.01), n.clone().negate());
  const exit = ray.intersectObject(mesh, false).find((h) => h.distance > 0.05);
  material.side = side;
  const r = (v: number, step: number) => Math.round(v / step) * step || 0;
  const p = (v: number) => +r(v, 0.1).toFixed(1); // as fine as the sliders
  const d = (v: number) => +r(v, 0.001).toFixed(3);
  return {
    pos: [p(point.x), p(point.y), p(point.z)],
    dir: [d(n.x), d(n.y), d(n.z)],
    ...(exit ? { thickness: Math.round((exit.distance + 0.01) * 100) / 100 } : {}),
  };
}

/** A hole the model has, marked at one of its ends; the area to tap is a little wider for small ones. */
function HoleMark({ hole, end, color, onPick }: { hole: RoundHole; end: 0 | 1; color: string; onPick?: (e: ThreeEvent<MouseEvent>) => void }) {
  const { position, quaternion } = useMemo(() => {
    const out = new THREE.Vector3(...hole.axis).multiplyScalar(end ? -1 : 1);
    return {
      position: new THREE.Vector3(...hole.center).addScaledVector(out, hole.depth / 2 + 0.03),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), out),
    };
  }, [hole, end]);
  const r = hole.diameter / 2;
  return (
    <group position={position} quaternion={quaternion}>
      {onPick && (
        <mesh onClick={onPick}>
          <circleGeometry args={[r + Math.min(1.5, r / 2), 32]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      )}
      <mesh raycast={() => null}>
        <circleGeometry args={[r, 48]} />
        <meshBasicMaterial color={color} toneMapped={false} transparent opacity={0.85} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Dimension lines along the part's width (X), depth (Y) and height (Z), just outside its box. */
function Dimensions({ bbox, label, color }: { bbox: BoundingBox; label: (n: number) => string; color: string }) {
  const [x0, y0, z0] = bbox.min;
  const [x1, y1, z1] = bbox.max;
  const off = Math.max(2, Math.hypot(...bbox.size) * 0.06);
  const tick = off * 0.35;
  const lines: { from: Vec; to: Vec; tick: Vec; size: number }[] = [
    { from: [x0, y0 - off, z0], to: [x1, y0 - off, z0], tick: [0, tick, 0], size: bbox.size[0] },
    { from: [x1 + off, y0, z0], to: [x1 + off, y1, z0], tick: [tick, 0, 0], size: bbox.size[1] },
    { from: [x1 + off, y0 - off, z0], to: [x1 + off, y0 - off, z1], tick: [tick, 0, 0], size: bbox.size[2] },
  ];
  return (
    <group>
      {lines.map((l, i) => {
        const end = (p: Vec): [Vec, Vec] => [[p[0] - l.tick[0], p[1] - l.tick[1], p[2] - l.tick[2]], [p[0] + l.tick[0], p[1] + l.tick[1], p[2] + l.tick[2]]];
        // The height label sits at the top end, so it does not meet the width label when seen from the side.
        const mid: Vec = i === 2 ? [l.to[0], l.to[1], l.to[2] + tick] : [(l.from[0] + l.to[0]) / 2, (l.from[1] + l.to[1]) / 2, (l.from[2] + l.to[2]) / 2];
        return (
          <group key={i}>
            <Line points={[l.from, l.to]} color={color} lineWidth={1.5} />
            <Line points={end(l.from)} color={color} lineWidth={1.5} />
            <Line points={end(l.to)} color={color} lineWidth={1.5} />
            <Html position={mid} center zIndexRange={[5, 0]}>
              <div className="dim-label" data-testid={`dim-${"xyz"[i]}`}>{label(l.size)}</div>
            </Html>
          </group>
        );
      })}
    </group>
  );
}

type Controls = { target: THREE.Vector3; update: () => void; dispatchEvent: (e: { type: "start" | "end" }) => void };

/** Gives the view's key handler to the element around the canvas: arrows, + and −, and 0 for the starting angle. */
function ViewKeys({ handler }: { handler: RefObject<((key: string) => boolean) | undefined> }) {
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as Controls | null;
  useEffect(() => {
    handler.current = (key) => {
      if (!controls) return false;
      const from = camera.position.clone().sub(controls.target);
      const start = new THREE.Vector3(...DEFAULT_VIEW).setLength(from.length());
      const to = key === "0" ? start.toArray() : turnView(from.toArray(), key);
      if (!to) return false;
      // Like a drag, so the view keeps its place when its shape changes.
      controls.dispatchEvent({ type: "start" });
      camera.position.copy(controls.target).add(new THREE.Vector3(...to));
      controls.update();
      controls.dispatchEvent({ type: "end" });
      return true;
    };
    return () => {
      handler.current = undefined;
    };
  }, [camera, controls, handler]);
  return null;
}

/** Re-frames the camera on first render and when the part size changes a lot, not on every slider tick. */
function FitOnResize({ bbox, viewKey }: { bbox: BoundingBox | undefined; viewKey: number | string }) {
  const bounds = useBounds();
  const camera = useThree((s) => s.camera);
  const controls = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const last = useRef<number>(0);
  const lastKey = useRef(viewKey);
  const lastBox = useRef<BoundingBox | undefined>(undefined);
  useEffect(() => {
    if (!bbox) return;
    // With the same box as before, a new key still waits for the render of the new part.
    const boxChanged = bbox !== lastBox.current;
    lastBox.current = bbox;
    const diag = Math.hypot(...bbox.size);
    const newPart = lastKey.current !== viewKey && boxChanged;
    if (newPart) {
      // Look from the default angle again; fit() then moves along that direction.
      const center = new THREE.Vector3(...bbox.min).add(new THREE.Vector3(...bbox.max)).multiplyScalar(0.5);
      camera.position.copy(center).add(new THREE.Vector3(...DEFAULT_VIEW));
      if (controls) {
        controls.target.copy(center);
        controls.update();
      }
      camera.lookAt(center);
      lastKey.current = viewKey;
    }
    if (newPart || last.current === 0 || Math.abs(diag - last.current) / last.current > 0.35) {
      bounds.refresh().clip().fit();
      last.current = diag;
    }
  }, [bbox, bounds, viewKey, camera, controls]);

  // Another shape of the view (full screen, a rotated phone, a pane opened): fit again, unless the user has moved it.
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const fittedAspect = useRef(aspect);
  const moved = useRef(false);
  useEffect(() => {
    moved.current = false;
  }, [viewKey]);
  useEffect(() => {
    const target = controls as unknown as { addEventListener?: (e: string, f: () => void) => void; removeEventListener?: (e: string, f: () => void) => void } | null;
    // A mere tap also starts and ends a movement: only a changed camera counts.
    let from = "";
    const pose = () => [...camera.position.toArray(), ...camera.quaternion.toArray()].map((n) => n.toFixed(3)).join();
    const onStart = () => (from = pose());
    const onEnd = () => {
      if (pose() !== from) moved.current = true;
    };
    target?.addEventListener?.("start", onStart);
    target?.addEventListener?.("end", onEnd);
    return () => {
      target?.removeEventListener?.("start", onStart);
      target?.removeEventListener?.("end", onEnd);
    };
  }, [controls, camera]);
  useEffect(() => {
    if (!last.current || Math.abs(Math.log(aspect / fittedAspect.current)) < 0.2) return;
    fittedAspect.current = aspect;
    if (!moved.current) bounds.refresh().clip().fit();
  }, [aspect, bounds]);
  return null;
}

/** The plate preview's plate: a tinted area from (0, 0), inside the camera bounds so the view frames it. */
function BuildPlate({ size: [w, d], color }: { size: [number, number]; color: string }) {
  return (
    <mesh position={[w / 2, d / 2, -0.2]} raycast={() => null}>
      <planeGeometry args={[w, d]} />
      <meshBasicMaterial color={color} transparent opacity={0.18} depthWrite={false} />
    </mesh>
  );
}

/** A grid of the plate's size with its outline, outside the camera bounds so a small part still fills the view. */
function PlateGrid({ size: [w, d], center: [cx, cy], cell, section }: { size: [number, number]; center: [number, number]; cell: string; section: string }) {
  return (
    <group position={[cx, cy, 0]}>
      <Grid rotation={[Math.PI / 2, 0, 0]} args={[w, d]} cellSize={10} sectionSize={50} cellColor={cell} sectionColor={section} fadeDistance={2000} fadeStrength={0} />
      <Line points={[[-w / 2, -d / 2, 0], [w / 2, -d / 2, 0], [w / 2, d / 2, 0], [-w / 2, d / 2, 0], [-w / 2, -d / 2, 0]]} color={section} lineWidth={2} raycast={() => null} />
    </group>
  );
}
