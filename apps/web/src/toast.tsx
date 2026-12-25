/**
 * Short confirmations ("Saved", "Download started") at the bottom of the screen. The container is a popover
 * where the browser has them, so a toast also shows above an open dialog (dialogs sit in the top layer).
 */
import { useEffect, useRef, useSyncExternalStore } from "react";

interface Toast {
  id: number;
  text: string;
  /** Tapping the toast does this, e.g. goes to what it is about. */
  onTap?: () => void;
  /** A button next to the text does it instead, e.g. "Undo". */
  action?: string;
}

const SHOW_MS = 2600;
/** Long texts stay until they can be read. */
const READ_MS_PER_CHAR = 65;
/** Longer, to leave time for the tap. */
const SHOW_TAP_MS = 5000;
/** Longer still: read what happened, then decide. */
const SHOW_ACTION_MS = 9000;
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function remove(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(text: string, onTap?: () => void, action?: string) {
  const id = nextId++;
  // The same action again replaces its toast instead of stacking up.
  const others = onTap ? toasts.filter((t) => !t.onTap || t.action !== action) : toasts;
  toasts = [...others.slice(-2), { id, text, ...(onTap ? { onTap } : {}), ...(action ? { action } : {}) }]; // at most three at once
  emit();
  setTimeout(() => remove(id), action ? SHOW_ACTION_MS : Math.max(onTap ? SHOW_TAP_MS : SHOW_MS, text.length * READ_MS_PER_CHAR));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export function Toasts() {
  const list = useSyncExternalStore(subscribe, () => toasts, () => toasts);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current as (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void }) | null;
    if (!el?.showPopover) return;
    try {
      // Hidden and shown again, so it lands above a dialog opened since.
      if (el.matches(":popover-open")) el.hidePopover?.();
      if (list.length > 0) el.showPopover();
    } catch {
      // Popover not usable: the fixed position still shows it outside dialogs.
    }
  }, [list]);
  return (
    <div ref={ref} className="toasts" popover="manual" role="status" aria-live="polite" data-testid="toasts">
      {list.map((t) =>
        t.onTap && t.action ? (
          <div key={t.id} className="toast toast-action">
            <span>{t.text}</span>
            <button type="button" onClick={() => {
              remove(t.id);
              t.onTap?.();
            }}>
              {t.action}
            </button>
          </div>
        ) : t.onTap ? (
          <button key={t.id} type="button" className="toast toast-tap" onClick={() => {
            remove(t.id);
            t.onTap?.();
          }}>
            {t.text}
          </button>
        ) : (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ),
      )}
    </div>
  );
}
