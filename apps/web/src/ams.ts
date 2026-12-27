/**
 * Follows the filament in the AMS of the profile's printer (Home Assistant add-on): when the active slot's material changes,
 * the profile's material switches with it. A material picked by hand stays until the AMS changes again
 * or another printer is chosen. The server finds the printer in Home Assistant (apps/server/src/ams.ts).
 */
import { filamentLabel, materialForFilament, materialKey, materialName, materialOfFilament, sameMaterialName, type Material, type MaterialChoice } from "@partailor/core";
import { useEffect, useRef, useState } from "react";
import { storageKey, STATIC } from "./mode";
import { readJson, writeJson } from "./storage";
import { changeFilament, filament, type ActiveFilament, type FilamentAnswer } from "./system/api";

const KEY = storageKey("amsMaterial");
/** The material the AMS showed last, kept across reloads: otherwise every reload would undo a choice by hand. */
const SEEN = storageKey("amsLastSeen");
/** The printer whose AMS that was; missing when an older version saved it. */
const SEEN_AT = storageKey("amsLastSeenPrinter");
/** A material as one text, for comparing and storing: "PETG", or "own:petg-cf". */
export const choiceKey = (c: MaterialChoice): string => (c.ownMaterial === undefined ? c.material : `own:${materialKey(c.ownMaterial)}`);
/** The material the AMS stands for; undefined without one. */
export const loadedMaterial = (active: ActiveFilament | null): MaterialChoice | undefined =>
  active?.material ? { material: active.material, ...(active.ownMaterial === undefined ? {} : { ownMaterial: active.ownMaterial }) } : undefined;

/** The key (choiceKey) seen last. null: never looked, or at another printer's AMS; undefined: a filament without a profile. */
export function amsLastSeen(store?: Storage, printer?: string): string | undefined | null {
  const at = readJson<string | null>(SEEN_AT, null, store);
  if (printer !== undefined && at !== null && at !== printer) return null;
  const seen = readJson<string | null>(SEEN, null, store);
  return seen === null ? null : seen || undefined;
}
export function setAmsLastSeen(seen: string | undefined | null, store?: Storage, printer?: string) {
  writeJson(SEEN, seen === null ? null : (seen ?? ""), store);
  if (printer !== undefined) writeJson(SEEN_AT, printer, store);
}
export const AMS_CHANGED = "partailor:ams";
const POLL_MS = 60_000;

/** Whether to follow the AMS (on unless switched off). */
export const followAms = (store?: Storage) => readJson<boolean>(KEY, true, store) !== false;
export function setFollowAms(on: boolean, store?: Storage) {
  writeJson(KEY, on, store);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AMS_CHANGED));
}

/**
 * Whether to switch to the AMS's material `seen`: only when it differs from the one seen last time (on the first
 * look: from the current one). All three as choiceKey.
 */
export function amsSwitch(seen: string | undefined, lastSeen: string | undefined | null, current: string, follow: boolean): boolean {
  return follow && seen !== undefined && seen !== current && (lastSeen === null || seen !== lastSeen);
}

/**
 * The filament to offer "always this material" for, after the user picked a material by hand while the AMS stands for
 * another one. Not for a material the filament can not be: then the choice is for another print.
 */
export function filamentToRemember(active: ActiveFilament | null, picked: MaterialChoice, follow: boolean): string | undefined {
  if (!follow || !active) return undefined;
  const loaded = loadedMaterial(active);
  if (loaded && choiceKey(loaded) === choiceKey(picked)) return undefined;
  const type = materialOfFilament(active.type);
  if (type && type !== picked.material) return undefined;
  // An own material just made with the filament's name is found without asking.
  if (!active.remembered && picked.ownMaterial !== undefined && materialForFilament(active, [{ name: picked.ownMaterial, base: picked.material }])?.ownMaterial !== undefined) return undefined;
  return filamentLabel(active);
}

let latest: FilamentAnswer | undefined;
/** The last answer from the server, for the settings. */
export const lastFilament = () => latest;

/** What the profile's printer is doing, if Home Assistant tells. */
export const printerState = () => (latest?.available ? latest.print : undefined);

/** Which printer in Home Assistant belongs to `printer`: its id, "none", or null for automatic. Takes its material right away. */
export async function chooseAmsPrinter(printer: string, device: string | null): Promise<FilamentAnswer> {
  const answer = await changeFilament({ printer, device });
  window.dispatchEvent(new Event(AMS_CHANGED));
  return answer;
}

/** The material for a filament from now on; null for automatic. */
export async function rememberFilament(printer: string, name: string, material: string | null): Promise<FilamentAnswer> {
  const answer = await changeFilament({ printer, filament: name, material });
  latest = answer;
  window.dispatchEvent(new Event(AMS_CHANGED));
  return answer;
}

/** Takes the choices along when an own material is renamed. Not worth failing the rename for. */
export async function renameAmsMaterial(printer: string, previousMaterial: string, material: string): Promise<void> {
  if (latest?.available && latest.filaments.some((f) => sameMaterialName(f.material, previousMaterial))) await changeFilament({ printer, previousMaterial, material }).catch(() => undefined);
}

/** Takes the choice along when a printer is renamed. Not worth failing the rename for. */
export async function renameAmsPrinter(previous: string, printer: string): Promise<void> {
  if (latest?.available) await changeFilament({ printer, previous }).catch(() => undefined);
}

/** Polls the server (add-on only; stops for good where it is not available) and switches the material. */
export function useAmsMaterial(printer: string, material: MaterialChoice, setMaterial: (m: Material, own?: string) => void, onSwitch: (name: string, label: string) => void) {
  const lastSeen = useRef<string | undefined | null>("unread");
  if (lastSeen.current === "unread") lastSeen.current = amsLastSeen(undefined, printer);
  const current = useRef("");
  current.current = choiceKey(material);
  const actions = useRef({ setMaterial, onSwitch });
  actions.current = { setMaterial, onSwitch };
  const [, setTick] = useState(0);
  const lookedAt = useRef(printer);
  useEffect(() => {
    if (STATIC) return;
    if (lookedAt.current !== printer) {
      lookedAt.current = printer;
      lastSeen.current = null; // another printer: take its AMS's material right away
    }
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    // Kept here too, in case the browser stores nothing.
    const see = (m: string | undefined | null) => setAmsLastSeen((lastSeen.current = m), undefined, printer);
    const look = async () => {
      let answer: FilamentAnswer;
      try {
        answer = await filament(printer);
      } catch {
        return;
      }
      if (stopped) return;
      latest = answer;
      setTick((n) => n + 1);
      if (!answer.available) {
        if (answer.reason !== "error") stop();
        return;
      }
      if (!answer.active) return;
      const loaded = loadedMaterial(answer.active);
      const seen = loaded && choiceKey(loaded);
      const change = amsSwitch(seen, lastSeen.current, current.current, followAms());
      see(seen);
      if (loaded && change) {
        actions.current.setMaterial(loaded.material, loaded.ownMaterial);
        actions.current.onSwitch(materialName(loaded), filamentLabel(answer.active));
      }
    };
    const onVisible = () => document.visibilityState === "visible" && void look();
    const stop = () => {
      stopped = true;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(AMS_CHANGED, onFollow);
    };
    const onFollow = () => {
      see(null); // switched on again: take the AMS's material right away
      void look();
    };
    void look();
    timer = setInterval(() => document.visibilityState === "visible" && void look(), POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(AMS_CHANGED, onFollow);
    return stop;
  }, [printer]);
}
