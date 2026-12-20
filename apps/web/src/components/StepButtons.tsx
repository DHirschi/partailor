import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

/** Decimal places of a step such as 0.1 or 0.25, so steps do not drift into 2.4000000000000004. */
const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;

/** One step up (+1) or down (-1), without stepping past min or max. */
export function stepValue(value: number, dir: 1 | -1, step = 1, min?: number, max?: number): number {
  const places = Math.max(decimals(step), decimals(value));
  let next = Number((value + dir * step).toFixed(places));
  // Only the bound it moves towards: a typed value beyond the range stays reachable step by step.
  if (dir < 0 && min !== undefined && next < min) next = Math.min(value, min);
  if (dir > 0 && max !== undefined && next > max) next = Math.max(value, max);
  return next;
}

const FIRST_REPEAT = 400;
/** Below the render debounce, so a held button renders once it is let go. */
const FASTEST = 60;

/** − and + next to a number field; holding one keeps stepping, faster the longer it is held. */
export function StepButtons({ value, step, min, max, onChange, label }: { value: number; step?: number; min?: number; max?: number; onChange: (n: number) => void; label: string }) {
  const { t } = useTranslation();
  const latest = useRef(value);
  latest.current = value;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stop = () => clearTimeout(timer.current);
  useEffect(() => stop, []);

  // A tap steps when the finger lifts, so a scroll that starts on a button (pointercancel) changes nothing.
  const held = useRef(true);
  const step1 = (dir: 1 | -1) => {
    const next = stepValue(latest.current, dir, step, min, max);
    latest.current = next;
    onChange(next);
  };

  function press(dir: 1 | -1) {
    stop();
    held.current = false;
    let delay = FIRST_REPEAT;
    const again = () => {
      held.current = true;
      step1(dir);
      delay = Math.max(FASTEST, delay * 0.7);
      timer.current = setTimeout(again, delay);
    };
    timer.current = setTimeout(again, delay);
  }

  function release(dir: 1 | -1) {
    stop();
    if (!held.current) step1(dir);
    held.current = true; // a pointerleave after the lift must not step again
  }

  const cancel = () => {
    stop();
    held.current = true;
  };

  const button = (dir: 1 | -1) => (
    <button
      type="button"
      className="step-button"
      aria-label={t(dir > 0 ? "params.increase" : "params.decrease", { name: label })}
      disabled={dir > 0 ? max !== undefined && value >= max : min !== undefined && value <= min}
      onPointerDown={(e) => {
        e.preventDefault(); // no focus, no text selection, no long-press menu
        press(dir);
      }}
      onPointerUp={() => release(dir)}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onChange(stepValue(value, dir, step, min, max));
        }
      }}
    >
      {dir > 0 ? "+" : "−"}
    </button>
  );
  return (
    <>
      {button(-1)}
      {button(1)}
    </>
  );
}
