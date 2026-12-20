/**
 * Undo and redo for parameter values. Changes in quick succession (a slider drag, a held +/- button)
 * count as one step.
 */
export interface History<V> {
  past: V[];
  present: V;
  future: V[];
  /** When the present was last changed by a recorded edit (not by undo or redo). */
  at: number;
}

const LIMIT = 100;
export const COALESCE_MS = 700;

export const startHistory = <V>(present: V): History<V> => ({ past: [], present, future: [], at: -Infinity });

export function record<V>(h: History<V>, next: V, now: number, same: (a: V, b: V) => boolean): History<V> {
  if (same(h.present, next)) return h;
  if (now - h.at < COALESCE_MS && h.past.length > 0) return { ...h, present: next, future: [], at: now };
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [], at: now };
}

export function undo<V>(h: History<V>): History<V> {
  const prev = h.past[h.past.length - 1];
  if (prev === undefined) return h;
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future], at: -Infinity };
}

export function redo<V>(h: History<V>): History<V> {
  const [next, ...rest] = h.future;
  if (next === undefined) return h;
  return { past: [...h.past, h.present], present: next, future: rest, at: -Infinity };
}
