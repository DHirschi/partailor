/**
 * The public beta: a badge in the header, a feedback link, and a note on features whose printed results the
 * maintainer has not checked yet. Remove an entry once it has been print-tested.
 */
import type { CalibrationSetup } from "@partailor/core";
import { SOURCE_URL } from "./mode";

/** Templates not print-tested yet. */
export const UNTESTED_TEMPLATES: ReadonlySet<string> = new Set(["snapLidBox", "keyTag"]);
/** Calibration plates not print-tested yet. */
export const UNTESTED_CALIBRATIONS: ReadonlySet<CalibrationSetup["kind"]> = new Set<CalibrationSetup["kind"]>(["insert", "screw"]);

/** GitHub's form chooser: beta feedback, a bug report, or a tolerance atlas entry. */
export function feedbackUrl(source = SOURCE_URL): string {
  return `${source.replace(/\/$/, "")}/issues/new/choose`;
}
