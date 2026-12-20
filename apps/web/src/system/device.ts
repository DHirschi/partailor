/**
 * Keeping a browser-only library safe: ask the browser to keep the site's data (Safari otherwise may clear it after
 * about a week without a visit), and help install the app on the home screen, where that rule does not apply.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

/** Chrome and Edge offer installing through this event; Safari and Firefox do not have it. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let installPrompt: InstallPrompt | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // offered in the settings instead of the browser's own banner
    installPrompt = e as InstallPrompt;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installPrompt = undefined;
    emit();
  });
}

/** True when the app runs from the home screen (or as an installed app), not in a browser tab. */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export type DeviceKind = "ios" | "android" | "desktop";

/**
 * Which storage rules apply. iPhone and iPad (also iPads that report themselves as a Mac, and every browser there,
 * since all use Safari's engine): data of a site not opened for 7 days is deleted, except for the app on the Home
 * Screen. Android: deleted only when space runs low; installing makes that rarer. Desktop: like Android.
 */
export function deviceKind(ua: string, platform = "", touchPoints = 0): DeviceKind {
  if (/iPhone|iPad|iPod/.test(ua) || (platform === "MacIntel" && touchPoints > 1)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export function currentDevice(): DeviceKind {
  if (typeof navigator === "undefined") return "desktop";
  return deviceKind(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
}

/** Install through the browser's own dialog, where it offers one; undefined otherwise. */
export function useInstall(): (() => Promise<void>) | undefined {
  const prompt = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    () => installPrompt,
    () => undefined,
  );
  if (!prompt) return undefined;
  return async () => {
    await prompt.prompt();
    await prompt.userChoice.catch(() => undefined);
    installPrompt = undefined;
    emit();
  };
}

/** Whether the browser promised to keep the site's data; undefined where it cannot tell. */
export async function isPersisted(): Promise<boolean | undefined> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : undefined;
  } catch {
    return undefined;
  }
}

/** Asks the browser to keep the site's data. Firefox asks the user, so call it after something the user did. */
export async function requestPersistence(): Promise<boolean | undefined> {
  try {
    if (!navigator.storage?.persist) return undefined;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return undefined;
  }
}

export function usePersisted(): [boolean | undefined, () => Promise<void>] {
  const [persisted, setPersisted] = useState<boolean>();
  useEffect(() => {
    let live = true;
    void isPersisted().then((p) => live && setPersisted(p));
    return () => {
      live = false;
    };
  }, []);
  return [persisted, async () => setPersisted(await requestPersistence())];
}
