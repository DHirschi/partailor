/**
 * The fit code: a fit profile as a short text people paste into Partailor-made models elsewhere (MakerWorld's
 * customizer, OpenSCAD on a computer), so those parts use their calibrated clearances without the app.
 *
 *   PF1-XXXX-XXXX-XXXX-XXXX-XXXX-XXXX
 *
 * After the "PF1" version prefix come 24 Crockford base-32 digits: the material (1), the ten clearances printed
 * loose/slide/press, external loose/slide/press, thread loose/slide/press and hole compensation (2 each, in
 * hundredths of a mm plus 100), whether the profile is calibrated (1) and a checksum (2). Dashes, spaces and letter
 * case do not matter; I and L read as 1, O as 0. partailor.scad decodes the same format (p2f_decode).
 */
import { calibrationState, FITS, MATERIALS, threadFits, type FitProfile, type FitTable, type Material } from "./profile.js";

export const FIT_CODE_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const PREFIX = "PF1";
const OFFSET = 100;
const DATA_DIGITS = 22;
const CHECK_MOD = 1009;

export interface FitCodeValues {
  material: Material;
  printed: FitTable;
  external: FitTable;
  thread: FitTable;
  holeComp: number;
  calibrated: boolean;
}

/** Weighted sum of the data digits: catches any single wrong digit and any swap of two neighbours. */
function checksum(digits: number[]): number {
  return digits.reduce((s, d, i) => s + d * (i + 1), 0) % CHECK_MOD;
}

function twoDigits(n: number): number[] {
  return [Math.floor(n / 32), n % 32];
}

function encodeValue(v: number): number[] {
  const n = Math.round(v * 100) + OFFSET;
  if (n < 0 || n > 1023) throw new Error(`fit code: value ${v} out of range`);
  return twoDigits(n);
}

export function encodeFitCode(p: FitProfile): string {
  const thread = threadFits(p);
  const values = [...FITS.map((f) => p.printed[f]), ...FITS.map((f) => p.external[f]), ...FITS.map((f) => thread[f]), p.holeComp];
  const data = [MATERIALS.indexOf(p.material), ...values.flatMap(encodeValue), calibrationState(p) === "full" ? 1 : 0];
  const all = [...data, ...twoDigits(checksum(data))];
  const text = all.map((d) => FIT_CODE_ALPHABET[d]).join("");
  return `${PREFIX}-${text.match(/.{4}/g)!.join("-")}`;
}

function digit(c: string): number | undefined {
  const u = c.toUpperCase();
  const i = FIT_CODE_ALPHABET.indexOf(u === "I" || u === "L" ? "1" : u === "O" ? "0" : u);
  return i < 0 ? undefined : i;
}

/** The values in a fit code, or undefined when it is not a valid one (typo, wrong length, other version). */
export function decodeFitCode(code: string): FitCodeValues | undefined {
  const chars = [...code.trim()].filter((c) => c !== "-" && c !== " ");
  if (chars.length !== PREFIX.length + DATA_DIGITS + 2) return undefined;
  if (chars.slice(0, 3).map((c) => FIT_CODE_ALPHABET[digit(c) ?? -1]).join("") !== PREFIX) return undefined;
  const d = chars.slice(3).map(digit);
  if (d.some((x) => x === undefined)) return undefined;
  const digits = d as number[];
  const data = digits.slice(0, DATA_DIGITS);
  if (digits[DATA_DIGITS]! * 32 + digits[DATA_DIGITS + 1]! !== checksum(data)) return undefined;
  const material = MATERIALS[data[0]!];
  if (!material) return undefined;
  const v = (k: number) => (data[1 + 2 * k]! * 32 + data[2 + 2 * k]! - OFFSET) / 100;
  const table = (start: number): FitTable => ({ loose: v(start), slide: v(start + 1), press: v(start + 2) });
  return { material, printed: table(0), external: table(3), thread: table(6), holeComp: v(9), calibrated: data[21] === 1 };
}
