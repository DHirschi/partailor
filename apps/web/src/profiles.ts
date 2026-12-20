import { storageKey } from "./mode";
import { readJson, readText, writeJson, writeText } from "./storage";
import { cleanPrinterName, detectDrift, MATERIALS, profileId, DEFAULT_PRINTER, ratedCounts, startingProfileInfo, suggestProfile, type FitProfile, type Material, type StartInfo } from "@partailor/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { library, type ProfileFeedback } from "./library/api";

// Profiles live in the library (the server's SQLite database, or IndexedDB in a
// browser-only build). Profiles from before M5 sit in localStorage; they are moved
// once and then removed. If the library can't be reached (plain `vite` dev without
// a server) the hook falls back to localStorage.
const LEGACY_KEY = storageKey("profiles");
const ACTIVE_KEY = storageKey("material");
const PRINTER_KEY = storageKey("printer");

export type ProfileStore = "loading" | "library" | "local";

function loadLocal(): Record<string, FitProfile> {
  const raw = readJson<Record<string, FitProfile> | null>(LEGACY_KEY, {}) ?? {};
  for (const p of Object.values(raw)) p.calibratedAt ??= {};
  return raw;
}

async function loadFromLibrary(): Promise<Record<string, FitProfile>> {
  const byId = Object.fromEntries((await library.listProfiles()).map((p) => [p.id, p]));
  const legacy = loadLocal();
  for (const p of Object.values(legacy)) {
    if (!byId[p.id]) byId[p.id] = await library.putProfile(p);
  }
  writeText(LEGACY_KEY, null);
  return byId;
}

export function useProfiles() {
  const [stored, setStored] = useState<Record<string, FitProfile>>({});
  const [printer, setPrinterState] = useState(() => cleanPrinterName(readText(PRINTER_KEY) ?? "") || DEFAULT_PRINTER);
  const setPrinter = useCallback((name: string) => {
    const clean = cleanPrinterName(name);
    if (clean) setPrinterState(clean);
  }, []);
  const [store, setStore] = useState<ProfileStore>("loading");
  const [error, setError] = useState<string>();
  const [material, setMaterial] = useState<Material>(() => {
    const m = readText(ACTIVE_KEY);
    return (MATERIALS as readonly string[]).includes(m ?? "") ? (m as Material) : "PLA";
  });

  useEffect(() => {
    let cancelled = false;
    loadFromLibrary().then(
      (profiles) => {
        if (cancelled) return;
        setStored(profiles);
        setStore("library");
      },
      () => {
        if (cancelled) return;
        setStored(loadLocal());
        setStore("local");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => void writeText(ACTIVE_KEY, material), [material]);
  useEffect(() => void writeText(PRINTER_KEY, printer), [printer]);
  /** Printers with saved (e.g. calibrated) profiles, so typed-in names stay in the picker. */
  const savedPrinters = useMemo(() => [...new Set(Object.values(stored).map((p) => p.printer))], [stored]);
  useEffect(() => {
    if (store === "local") writeJson(LEGACY_KEY, stored);
  }, [store, stored]);

  const saved = stored[profileId(printer, material)];
  // An unsaved profile starts from another material calibrated on this printer, the atlas, or generic values.
  const starting = useMemo(() => (saved ? undefined : startingProfileInfo(material, printer, Object.values(stored))), [saved, material, printer, stored]);
  const profile = saved ?? starting!.profile;
  /** Where the values of an unsaved profile come from; undefined once it is saved. */
  const start: StartInfo | undefined = starting?.start;

  const saveProfile = useCallback(
    (p: FitProfile) => {
      setStored((s) => ({ ...s, [p.id]: p }));
      if (store === "library") library.putProfile(p).then(() => setError(undefined), (e: Error) => setError(e.message));
    },
    [store],
  );
  const resetProfile = useCallback(
    (p: FitProfile) => {
      setStored((s) => {
        const next = { ...s };
        delete next[p.id];
        return next;
      });
      if (store === "library") library.deleteProfile(p.id).catch((e: Error) => setError(e.message));
    },
    [store],
  );

  return { profile, start, printer, setPrinter, savedPrinters, material, setMaterial, saveProfile, resetProfile, store, error };
}

const DISMISSED_KEY = storageKey("dismissedSuggestions");

/**
 * New clearances suggested by print feedback on parts made with this profile, until applied or dismissed.
 * `revision` reloads the feedback after the library changed.
 */
export function useFitSuggestion(profile: FitProfile, store: ProfileStore, revision: number) {
  const [feedback, setFeedback] = useState<ProfileFeedback[]>([]);
  const [dismissed, setDismissed] = useState<string[]>(() => readJson<string[]>(DISMISSED_KEY, []));
  useEffect(() => {
    if (store !== "library") return;
    let cancelled = false;
    library.profileFeedback(profile.id).then(
      (f) => !cancelled && setFeedback(f),
      () => !cancelled && setFeedback([]),
    );
    return () => {
      cancelled = true;
    };
  }, [profile.id, store, revision]);
  useEffect(() => void writeJson(DISMISSED_KEY, dismissed), [dismissed]);
  const suggestion = useMemo(() => {
    const s = suggestProfile(profile, feedback);
    if (!s) return undefined;
    const key = `${profile.id}|${s.changes.map((c) => `${c.mate}.${c.fit}:${c.from}>${c.to}`).join(",")}`;
    // A fit that fitted and then went one way several prints in a row: maybe a new nozzle or another filament.
    const drift = detectDrift(profile, feedback).filter((d) => s.changes.some((c) => c.mate === d.mate && c.fit === d.fit && !c.followsFrom));
    return dismissed.includes(key) ? undefined : { ...s, key, drift };
  }, [profile, feedback, dismissed]);
  const counts = useMemo(() => ratedCounts(feedback), [feedback]);
  const dismiss = (key: string) => setDismissed((d) => [...d.slice(-49), key]);
  /** How many prints with this profile were rated for a fit: what the profile learns from. */
  return { suggestion, dismiss, rated: feedback.length, counts };
}
