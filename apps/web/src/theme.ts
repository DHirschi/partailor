/**
 * Light or dark look: the setting is System (follow the device), Light or Dark. The resolved theme sits
 * on <html data-theme>, where the CSS variables switch, and the 3D view reads it through useTheme.
 */
import { useSyncExternalStore } from "react";
import { storageKey } from "./mode";
import { readText, writeText } from "./storage";

export type ThemeSetting = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = storageKey("theme");
const listeners = new Set<() => void>();

export function readThemeSetting(store?: Storage): ThemeSetting {
  const v = readText(KEY, store);
  return v === "light" || v === "dark" ? v : "system";
}

export function resolveTheme(setting: ThemeSetting, systemDark: boolean): Theme {
  return setting === "system" ? (systemDark ? "dark" : "light") : setting;
}

const media = () => (typeof matchMedia === "undefined" ? undefined : matchMedia("(prefers-color-scheme: dark)"));

function apply() {
  const theme = resolveTheme(readThemeSetting(), media()?.matches ?? false);
  document.documentElement.dataset.theme = theme;
  // Both metas (light and dark system scheme) follow the chosen theme once the app runs.
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute("content", theme === "dark" ? "#1c1917" : "#ffffff");
  for (const l of listeners) l();
}

export function setThemeSetting(setting: ThemeSetting) {
  writeText(KEY, setting === "system" ? null : setting);
  apply();
}

/** Applies the theme now and follows the device while the setting is System. Called once in main.tsx. */
export function initTheme() {
  apply();
  media()?.addEventListener("change", apply);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const useTheme = (): Theme =>
  useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === "dark" ? "dark" : "light"), () => "light");

export const useThemeSetting = (): ThemeSetting => useSyncExternalStore(subscribe, () => readThemeSetting(), () => "system");
