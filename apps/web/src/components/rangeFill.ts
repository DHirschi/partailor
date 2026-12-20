import type { CSSProperties } from "react";

/** How far a slider is filled, as the CSS variable --fill; the touch styles paint the track with it. */
export function rangeFill(value: number, min: number | undefined, max: number | undefined): CSSProperties {
  const span = (max ?? 0) - (min ?? 0);
  const ratio = span > 0 && Number.isFinite(value) ? (value - (min ?? 0)) / span : 0;
  return { "--fill": `${(Math.min(1, Math.max(0, ratio)) * 100).toFixed(1)}%` } as CSSProperties;
}
