/**
 * Follows the filament in the printer's AMS (Home Assistant add-on): when the active slot's material changes,
 * the profile's material switches with it. A material picked by hand stays until the AMS changes again.
 */
import type { Material } from "@partailor/core";
import { useEffect, useRef, useState } from "react";
import { storageKey, STATIC } from "./mode";
import { readJson, writeJson } from "./storage";
import { filament, type FilamentAnswer } from "./system/api";

const KEY = storageKey("amsMaterial");
export const AMS_CHANGED = "partailor:ams";
const POLL_MS = 60_000;

/** Whether to follow the AMS (on unless switched off). */
export const followAms = (store?: Storage) => readJson<boolean>(KEY, true, store) !== false;
export function setFollowAms(on: boolean, store?: Storage) {
  writeJson(KEY, on, store);
  if (typeof window !== "undefined") window.dispatchEvent(new Event(AMS_CHANGED));
}

/**
 * The material to switch to, or undefined: only when the AMS shows a material that differs from the one seen
 * last time (on the first look: from the current one).
 */
export function amsSwitch(seen: Material | undefined, lastSeen: Material | undefined | null, current: Material, follow: boolean): Material | undefined {
  if (!follow || !seen) return undefined;
  if (lastSeen === null) return seen !== current ? seen : undefined; // first look
  return seen !== lastSeen && seen !== current ? seen : undefined;
}

let latest: FilamentAnswer | undefined;
/** The last answer from the server, for the settings. */
export const lastFilament = () => latest;

/** Polls the server (add-on only; stops for good where it is not available) and switches the material. */
export function useAmsMaterial(material: Material, setMaterial: (m: Material) => void, onSwitch: (m: Material, label: string) => void) {
  const lastSeen = useRef<Material | undefined | null>(null);
  const current = useRef(material);
  current.current = material;
  const actions = useRef({ setMaterial, onSwitch });
  actions.current = { setMaterial, onSwitch };
  const [, setTick] = useState(0);
  useEffect(() => {
    if (STATIC) return;
    let stopped = false;
    let timer: ReturnType<typeof setInterval> | undefined;
    const look = async () => {
      let answer: FilamentAnswer;
      try {
        answer = await filament();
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
      const seen = answer.active?.material;
      const next = amsSwitch(seen, lastSeen.current, current.current, followAms());
      if (answer.active) lastSeen.current = seen;
      if (next) {
        actions.current.setMaterial(next);
        actions.current.onSwitch(next, answer.active?.name || answer.active?.type || next);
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
      lastSeen.current = null; // switched on again: take the AMS's material right away
      void look();
    };
    void look();
    timer = setInterval(() => document.visibilityState === "visible" && void look(), POLL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(AMS_CHANGED, onFollow);
    return stop;
  }, []);
}
