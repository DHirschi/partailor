/**
 * The way back when a part does not render: to the code and slider values that worked last. Nobody has to read the
 * console or know which of several changes broke it.
 */
import type { ScadValue } from "@partailor/core";
import { fingerprintValues } from "./values";

export interface PartState {
  code: string;
  values: Record<string, ScadValue>;
}

/**
 * Where to go back to, or undefined when nothing worked yet or nothing changed since. Code being typed (`typing`) is
 * broken most of the time, and the editor has its own undo.
 */
export function wayBack(good: PartState | undefined, now: PartState, typing: boolean): PartState | undefined {
  if (!good) return undefined;
  if (good.code !== now.code) return typing ? undefined : good;
  return fingerprintValues(good.values) === fingerprintValues(now.values) ? undefined : good;
}
