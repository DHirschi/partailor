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
}

const SHOW_MS = 2600;
/** Longer, to leave time for the tap. */
const SHOW_TAP_MS = 5000;
let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function remove(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function toast(text: string, onTap?: () => void) {
  const id = nextId++;
  // The same action again replaces its toast instead of stacking up.
  const others = onTap ? toasts.filter((t) => !t.onTap) : toasts;
  toasts = [...others.slice(-2), { id, text, ...(onTap ? { onTap } : {}) }]; // at most three at once
  emit();
  setTimeout(() => remove(id), onTap ? SHOW_TAP_MS : SHOW_MS);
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
        t.onTap ? (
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
