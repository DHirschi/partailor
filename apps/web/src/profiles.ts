import i18n from "i18next";
import { errorText } from "./errorText";
import { storageKey } from "./mode";
import { readJson, readTabText, writeJson, writeTabText, writeText } from "./storage";
import { cleanPrinterName, detectDrift, MATERIALS, profileId, DEFAULT_PRINTER, ratedCounts, startingProfileInfo, suggestProfile, type FitProfile, type Material, type StartInfo } from "@partailor/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { library, LOCAL_FALLBACK, RETRY_MS, type ProfileFeedback } from "./library/api";

// Profiles live in the library (the server's SQLite database, or IndexedDB in a
// browser-only build). Profiles from before M5 sit in localStorage; they are moved
// once and then removed. Without a library (plain `vite` dev without a server, or a
// browser that blocks IndexedDB) the hook falls back to localStorage. A server that
// does not answer is asked again instead: with other values than the calibrated ones
// parts would not fit, and what is calibrated meanwhile would be lost.
const LEGACY_KEY = storageKey("profiles");
const ACTIVE_KEY = storageKey("material");
const PRINTER_KEY = storageKey("printer");

/** Changes a profile, given how it is stored now (another tab or device may have changed it since it was loaded). */
export type ProfileUpdate = (current: FitProfile) => FitProfile;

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
  const [printer, setPrinterState] = useState(() => cleanPrinterName(readTabText(PRINTER_KEY) ?? "") || DEFAULT_PRINTER);
  const setPrinter = useCallback((name: string) => {
    const clean = cleanPrinterName(name);
    if (clean) setPrinterState(clean);
  }, []);
  const [store, setStore] = useState<ProfileStore>("loading");
  const [error, setError] = useState<string>();
  const [material, setMaterial] = useState<Material>(() => {
    const m = readTabText(ACTIVE_KEY);
    return (MATERIALS as readonly string[]).includes(m ?? "") ? (m as Material) : "PLA";
  });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const load = () =>
      loadFromLibrary().then(
        (profiles) => {
          if (cancelled) return;
          setStored(profiles);
          setStore("library");
          setError(undefined);
        },
        (e: unknown) => {
          if (cancelled) return;
          if (LOCAL_FALLBACK) {
            setStored(loadLocal());
            setStore("local");
            return;
          }
          setError(i18n.t("profile.loadError", { error: errorText(e) }));
          timer = setTimeout(load, RETRY_MS);
        },
      );
    void load();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  useEffect(() => void writeTabText(ACTIVE_KEY, material), [material]);
  useEffect(() => void writeTabText(PRINTER_KEY, printer), [printer]);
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

  // Back in this tab: another tab or device may have calibrated meanwhile.
  useEffect(() => {
    if (store !== "library") return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      library.listProfiles().then((list) => setStored(Object.fromEntries(list.map((p) => [p.id, p]))), () => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [store]);

  /** Saves a change to the current profile; rejects when it could not be saved. */
  const saveProfile = useCallback(
    async (update: ProfileUpdate) => {
      if (store === "loading") throw new Error(i18n.t("error.offline"));
      if (store === "local") {
        const next = update(profile);
        setStored((s) => ({ ...s, [next.id]: next }));
        return;
      }
      const current = (await library.listProfiles()).find((p) => p.id === profile.id) ?? profile;
      // Shown even if the update then refuses because of it.
      setStored((s) => (JSON.stringify(s[current.id]) === JSON.stringify(current) || current === profile ? s : { ...s, [current.id]: current }));
      const next = await library.putProfile(update(current));
      setStored((s) => ({ ...s, [next.id]: next }));
    },
    [store, profile],
  );
  const resetProfile = useCallback(
    (p: FitProfile) => {
      setStored((s) => {
        const next = { ...s };
        delete next[p.id];
        return next;
      });
      if (store === "library") library.deleteProfile(p.id).catch((e: unknown) => setError(errorText(e)));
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
