/**
 * Partailor Online: a new version installs in the background and waits. An app on the iPhone Home Screen is
 * seldom really closed, so it would stay on the old version for days; instead the page offers "Reload" as soon as
 * the new version is ready, and looks for one whenever it comes back to the foreground (at most once an hour).
 */
import { useSyncExternalStore } from "react";

let waiting: ServiceWorker | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const HOUR = 60 * 60 * 1000;

function offer(worker: ServiceWorker | null | undefined) {
  // Only an update: on the very first visit there is no controller and nothing to reload.
  if (!worker || !navigator.serviceWorker.controller) return;
  waiting = worker;
  emit();
}

export function registerServiceWorker(url = "sw.js") {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register(url).then(
      (reg) => {
        offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          worker?.addEventListener("statechange", () => worker.state === "installed" && offer(worker));
        });
        let checked = Date.now();
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState !== "visible" || Date.now() - checked < HOUR) return;
          checked = Date.now();
          void reg.update().catch(() => {});
        });
      },
      () => {},
    );
  });
}

/** Lets the waiting version take over and reloads the page with it. */
export function applyUpdate() {
  if (!waiting) return;
  navigator.serviceWorker.addEventListener("controllerchange", () => window.location.reload(), { once: true });
  waiting.postMessage({ type: "SKIP_WAITING" });
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => waiting !== undefined,
    () => false,
  );
}
