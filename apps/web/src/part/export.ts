/** Builds the downloaded STL or 3MF of the shown model (pure, so it can be tested without a browser). */
import {
  arrange,
  bambuObjectSettings,
  blockedCorner,
  calibrationState,
  DEFAULT_PRINT,
  footprint,
  indexMesh,
  parseCustomizer,
  parseFileNameParams,
  placeMesh,
  printLine,
  profileName,
  splitBodies,
  write3mf,
  type Bed,
  type CalibrationSetup,
  type FitProfile,
  type PrintSettings,
  type ScadValue,
  type Translations,
} from "@partailor/core";
import { fileName } from "./values";

export interface ExportInput {
  kind: "stl" | "3mf";
  stl: Uint8Array;
  positions: Float32Array;
  /** Set for a calibration piece; it prints with the default settings. */
  calibration?: CalibrationSetup;
  /** Name and version number of the part the file belongs to. */
  /** Without `n` when it could not be saved. */
  target?: { name: string; n?: number };
  profile: FitProfile;
  /** Print settings from the part's code. */
  settings: PrintSettings;
  values: Record<string, ScadValue>;
  code: string;
  /** File name (without extension) to use instead of the generated one, e.g. for a test piece. */
  title?: string;
  /** Main settings for the file name (see fileNameSuffix), e.g. `24.2mm_Slides`. */
  suffix?: string;
  /** Object name of body `n` when the model has separate pieces. */
  bodyLabel: (n: number) => string;
  /** A test piece printed along (3MF only): beside the part, both in the middle of this printer's plate. */
  along?: { name: string; positions: Float32Array; bed: Bed; printer: string };
}

export function exportFileName({ calibration, target, suffix }: Pick<ExportInput, "calibration" | "target" | "suffix">): string {
  if (calibration?.rows) return `partailor-calibration-${calibration.kind}-${calibration.rows.map((r) => `${r.type}-${r.size}`).join("_")}`;
  if (calibration) return `partailor-calibration-${calibration.kind}-${calibration.nominal}mm`;
  const extra = suffix ? `_${suffix}` : "";
  return target ? `${fileName(target.name)}${extra}${target.n === undefined ? "" : `-v${target.n}`}` : `partailor-part${extra}`;
}

/**
 * The values named by the code's `// @filename` line, for the download file name: numbers as they are
 * (`name:mm` adds "mm"), dropdowns by their translated label, text as typed. ASCII only.
 */
export function fileNameSuffix(code: string, values: Record<string, ScadValue>, tr: Translations = {}): string {
  const wanted = parseFileNameParams(code);
  if (wanted.length === 0) return "";
  const params = parseCustomizer(code);
  const parts = wanted.map((entry) => {
    const [name, unit = ""] = entry.split(":");
    const p = params.find((x) => x.name === name);
    if (!p) return "";
    const v = values[p.name] ?? p.default;
    if (p.type === "enum") {
      const label = p.options.find((o) => o.value === v)?.label ?? String(v);
      return asciiPart(tr[label] ?? label);
    }
    if (typeof v === "number") return `${Number(v.toPrecision(6))}${unit}`;
    if (typeof v === "string") return asciiPart(v);
    return "";
  });
  return parts.filter(Boolean).join("_").slice(0, 60);
}

function asciiPart(s: string): string {
  return fileName(s.replace(/\(.*?\)/g, "")).replace(/^partailor-part$/, "");
}

export function buildExport(input: ExportInput): { name: string; blob: Blob } {
  const { kind, calibration, target, profile } = input;
  const name = input.title ?? exportFileName(input);
  if (kind === "stl") return { name: `${name}.stl`, blob: new Blob([input.stl as BlobPart], { type: "model/stl" }) };
  const state = calibrationState(profile);
  const settings = calibration ? DEFAULT_PRINT : input.settings;
  // Separate pieces (box and lid, several caps) become separate objects the slicer can move one by one.
  const { along } = input;
  const [spot, alongSpot] = along ? arrange([footprint(input.positions), footprint(along.positions)], along.bed, { corner: blockedCorner(along.printer) }) : [];
  const bodies = splitBodies(spot ? placeMesh(input.positions, spot.x, spot.y) : indexMesh({ positions: input.positions }));
  const title = target?.name ?? name;
  const objects = bodies.map((mesh, i) => ({
    name: bodies.length > 1 ? `${title} – ${input.bodyLabel(i + 1)}` : title,
    mesh,
    settings: bambuObjectSettings(settings),
  }));
  if (along && alongSpot) objects.push({ name: along.name, mesh: placeMesh(along.positions, alongSpot.x, alongSpot.y), settings: bambuObjectSettings(settings) });
  const data = write3mf(objects, {
    title: name,
    metadata: calibration
      ? { "Partailor:Calibration": JSON.stringify(calibration) }
      : {
          ...(target ? { "Partailor:Part": target.n === undefined ? target.name : `${target.name} v${target.n}` } : {}),
          "Partailor:Parameters": JSON.stringify(input.values),
          "Partailor:Print": printLine(settings),
          "Partailor:Profile": `${profileName(profile)} (${state === "full" ? "calibrated" : state === "partial" ? "partially calibrated" : "uncalibrated"})`,
          "Partailor:Source": input.code,
        },
  });
  return { name: `${name}.3mf`, blob: new Blob([data as BlobPart], { type: "model/3mf" }) };
}
