import i18n from "i18next";
import type { HeldRating } from "./components/HoldCard";
import { errorText } from "./errorText";
import { storageKey } from "./mode";
import { readJson, readTabText, writeJson, writeTabText, writeText } from "./storage";
import { ConflictError, NOZZLES, PRINTERS, type LibraryStore, byTime, isNozzle, nozzleOf, usualNozzle, type Nozzle, cleanPrinterName, detectDrift, currentMaterial, findOwnMaterial, findProfile, materialName, sameMaterialName, MATERIALS, DEFAULT_PRINTER, ratedCounts, resetToStart, samePrinter, startingProfileInfo, suggestProfile, type FitProfile, type Material, type MaterialChoice, type OwnMaterial, type StartInfo } from "@partailor/core";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useOwnMaterials } from "./materials";
import { currentPrinters } from "./printers";
import { library, LOCAL_FALLBACK, RETRY_MS, type ProbeRating, type ProfileFeedback } from "./library/api";

// Profiles live in the library (the server's SQLite database, or IndexedDB in a
// browser-only build). Profiles from before M5 sit in localStorage; they are moved
// once and then removed. Without a library (plain `vite` dev without a server, or a
// browser that blocks IndexedDB) the hook falls back to localStorage. A server that
// does not answer is asked again instead: with other values than the calibrated ones
// parts would not fit, and what is calibrated meanwhile would be lost.
const LEGACY_KEY = storageKey("profiles");
const ACTIVE_KEY = storageKey("material");
/** Name of the own material in use; ACTIVE_KEY then holds the one it behaves like. */
const OWN_KEY = storageKey("ownMaterial");
const PRINTER_KEY = storageKey("printer");
/** Which nozzle is in which printer: { "bambu lab p2s": 0.6 }. */
const NOZZLES_KEY = storageKey("nozzles");

export type NozzleMap = Record<string, Nozzle>;
const nozzleKey = (printer: string) => cleanPrinterName(printer).toLowerCase();
export const withNozzle = (map: NozzleMap, printer: string, nozzle: Nozzle): NozzleMap => ({ ...map, [nozzleKey(printer)]: nozzle });

/** The nozzle chosen for a printer, or the one its saved profiles suggest. */
export function nozzleOfPrinter(map: NozzleMap, printer: string, profiles: readonly FitProfile[]): Nozzle {
  const chosen: unknown = map[nozzleKey(printer)];
  return isNozzle(chosen) ? chosen : usualNozzle(profiles, printer);
}

/** The printer and nozzle a part was made for when they are not the ones in use. */
export function madeForOther(made: FitProfile, profiles: readonly FitProfile[], printer: string, nozzle: Nozzle): { printer: string; nozzle: Nozzle } | undefined {
  const wanted = nozzleOf(made);
  // A renamed printer keeps its profiles' ids: then it is the same one.
  const same = samePrinter(made.printer, printer) || findProfile(profiles, printer, made.material, wanted, made.ownMaterial)?.id === made.id;
  return same && wanted === nozzle ? undefined : { printer: same ? printer : made.printer, nozzle: wanted };
}

/** Today's profile for the printer, material and nozzle a part was made with; `list` holds the own materials. */
export function currentProfile(profiles: readonly FitProfile[], made: FitProfile, list: readonly OwnMaterial[] = []): FitProfile {
  const nozzle = nozzleOf(made);
  const { material, ownMaterial } = currentMaterial(made, profiles, list);
  const kept = profiles.find((p) => p.id === made.id && sameMaterialName(p.ownMaterial, ownMaterial) && (ownMaterial !== undefined || p.material === material) && nozzleOf(p) === nozzle);
  // A renamed printer's profile keeps its id.
  return (
    (kept && kept.material !== material ? { ...kept, material } : kept) ??
    findProfile(profiles, made.printer, material, nozzle, ownMaterial) ??
    startingProfileInfo(material, made.printer, profiles, undefined, nozzle, ownMaterial).profile
  );
}

/** Changes a profile, given how it is stored now (another tab or device may have changed it since it was loaded). */
export type ProfileUpdate = (current: FitProfile) => FitProfile;

export type ProfileStore = "loading" | "library" | "local";

function loadLocal(): Record<string, FitProfile> {
  const raw = readJson<Record<string, FitProfile> | null>(LEGACY_KEY, {}) ?? {};
  for (const p of Object.values(raw)) p.calibratedAt ??= {};
  return raw;
}

async function loadFromLibrary(): Promise<Record<string, FitProfile>> {
  const legacy = Object.values(loadLocal());
  if (legacy.length) await changeProfiles(library, (all) => legacy.filter((p) => !all.some((o) => o.id === p.id)));
  const byId = Object.fromEntries((await library.listProfiles()).map((p) => [p.id, p]));
  writeText(LEGACY_KEY, null);
  return byId;
}

/**
 * Changes stored profiles: `change` gets all of them and gives the ones to save. When another tab or device saves one of
 * those in between, it is asked again with what is stored then, so neither change is lost.
 */
export async function changeProfiles(lib: Pick<LibraryStore, "listProfiles" | "putProfile">, change: (all: FitProfile[]) => readonly FitProfile[]): Promise<FitProfile[]> {
  const saved = new Map<string, FitProfile>();
  for (let tries = 5; ; tries--) {
    const all = await lib.listProfiles();
    try {
      for (const p of change(all)) saved.set(p.id, await lib.putProfile(p, all.find((o) => o.id === p.id) ?? null));
      return [...saved.values()];
    } catch (e) {
      if (!(e instanceof ConflictError)) throw e;
      if (tries <= 1) throw new Error(i18n.t("profile.changedElsewhere"));
    }
  }
}

type ProfileName = MaterialChoice & { printer: string };

/**
 * Profiles to save because a printer or material was renamed (old and new name in pairs), although nothing was calibrated:
 * prints were rated with them, and those ratings belong to the id made from the old name. `rated` lists the ids with ratings.
 * Where the new name has a profile or ratings of its own, those count.
 */
export function ratedUnderNewName(all: readonly FitProfile[], rated: readonly string[], names: readonly (readonly [ProfileName, ProfileName])[]): FitProfile[] {
  const out = new Map<string, FitProfile>();
  for (const [from, to] of names) {
    for (const nozzle of NOZZLES) {
      const saved = (n: ProfileName) => findProfile(all, n.printer, n.material, nozzle, n.ownMaterial);
      if (saved(from) || saved(to)) continue;
      const fresh = (n: ProfileName) => startingProfileInfo(n.material, n.printer, all, undefined, nozzle, n.ownMaterial).profile;
      const [old, next] = [fresh(from), fresh(to)];
      if (old.id === next.id || !rated.includes(old.id) || rated.includes(next.id)) continue;
      out.set(old.id, { ...old, printer: next.printer, ...(next.ownMaterial === undefined ? {} : { ownMaterial: next.ownMaterial }) });
    }
  }
  return [...out.values()];
}

/** The profiles of printer `from` under its new name `to`, without those `to` already has. */
export function movedProfiles(all: readonly FitProfile[], from: string, to: string): FitProfile[] {
  const moving = all.filter((p) => samePrinter(p.printer, from));
  return moving.filter((p) => !all.some((o) => !moving.includes(o) && sameMaterialName(materialName(o), materialName(p)) && nozzleOf(o) === nozzleOf(p) && samePrinter(o.printer, to))).map((p) => ({ ...p, printer: cleanPrinterName(to) }));
}

/** The profiles of the own material `from` under its new name `to`, without those `to` already has. */
export function renamedMaterial(all: readonly FitProfile[], from: string, to: string): FitProfile[] {
  const moving = all.filter((p) => p.ownMaterial !== undefined && sameMaterialName(p.ownMaterial, from));
  return moving
    .filter((p) => !all.some((o) => !moving.includes(o) && o.ownMaterial !== undefined && sameMaterialName(o.ownMaterial, to) && nozzleOf(o) === nozzleOf(p) && samePrinter(o.printer, p.printer)))
    .map((p) => ({ ...p, ownMaterial: to }));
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
  const [chosen, setChosen] = useState<MaterialChoice>(() => {
    const m = readTabText(ACTIVE_KEY);
    const own = readTabText(OWN_KEY);
    return { material: (MATERIALS as readonly string[]).includes(m ?? "") ? (m as Material) : "PLA", ...(own ? { ownMaterial: own } : {}) };
  });
  const setMaterial = useCallback((material: Material, ownMaterial?: string) => setChosen({ material, ...(ownMaterial === undefined ? {} : { ownMaterial }) }), []);
  const ownMaterials = useOwnMaterials();
  const listed = findOwnMaterial(ownMaterials, chosen.ownMaterial);
  // What it behaves like may have been changed since it was chosen.
  const material = listed?.base ?? chosen.material;
  const ownMaterial = listed?.name ?? chosen.ownMaterial;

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
  useEffect(() => void writeTabText(OWN_KEY, ownMaterial ?? ""), [ownMaterial]);
  useEffect(() => void writeTabText(PRINTER_KEY, printer), [printer]);
  /** Printers with saved (e.g. calibrated) profiles, so typed-in names stay in the picker. */
  const savedPrinters = useMemo(() => [...new Set(Object.values(stored).map((p) => p.printer))], [stored]);
  useEffect(() => {
    if (store === "local") writeJson(LEGACY_KEY, stored);
  }, [store, stored]);

  const [nozzles, setNozzles] = useState<NozzleMap>(() => readJson<NozzleMap | null>(NOZZLES_KEY, {}) ?? {});
  /** Remembers the nozzle of a printer: the current one unless another is named. */
  const setNozzle = useCallback(
    (n: Nozzle, of = printer) => {
      // Another tab may have chosen one for another printer.
      const next = withNozzle(readJson<NozzleMap | null>(NOZZLES_KEY, {}) ?? {}, of, n);
      writeJson(NOZZLES_KEY, next);
      setNozzles((mine) => ({ ...mine, ...next }));
    },
    [printer],
  );
  const nozzle = nozzleOfPrinter(nozzles, printer, Object.values(stored));
  const saved = useMemo(() => findProfile(Object.values(stored), printer, material, nozzle, ownMaterial), [stored, printer, material, nozzle, ownMaterial]);
  // An unsaved profile starts from another material calibrated on this printer, the atlas, or generic values.
  const starting = useMemo(() => (saved ? undefined : startingProfileInfo(material, printer, Object.values(stored), undefined, nozzle, ownMaterial)), [saved, material, ownMaterial, printer, nozzle, stored]);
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

  const showProfiles = useCallback((next: readonly FitProfile[]) => setStored((s) => ({ ...s, ...Object.fromEntries(next.map((p) => [p.id, p])) })), []);
  /** Saves a change to the current profile; rejects when it could not be saved. */
  const saveProfile = useCallback(
    async (update: ProfileUpdate) => {
      if (store === "loading") throw new Error(i18n.t("error.offline"));
      if (store === "local") {
        const next = update(profile);
        setStored((s) => ({ ...s, [next.id]: next }));
        return;
      }
      const next = await changeProfiles(library, (all) => {
        const current = all.find((p) => p.id === profile.id) ?? profile;
        // Shown even if the update then refuses because of it.
        setStored((s) => (JSON.stringify(s[current.id]) === JSON.stringify(current) || current === profile ? s : { ...s, [current.id]: current }));
        return [update(current)];
      });
      showProfiles(next);
    },
    [store, profile, showProfiles],
  );
  /** Forgets what the current profile learned; it starts over with the values a new one would get. */
  const resetProfile = useCallback(async () => {
    if (store === "loading") throw new Error(i18n.t("error.offline"));
    const all = store === "local" ? Object.values(stored) : await library.listProfiles();
    const found = all.find((p) => p.id === profile.id);
    if (!found) return;
    const current = { ...found, material: profile.material };
    const others = all.filter((p) => p.id !== current.id);
    const fresh = resetToStart(current, others);
    // Without a saved profile the panel also tells where the values come from. A renamed printer's profile keeps
    // its entry instead: its id leads to its ratings.
    if (startingProfileInfo(current.material, current.printer, others, undefined, nozzleOf(current), current.ownMaterial).profile.id === current.id) {
      if (store === "library") await library.deleteProfile(current.id);
      setStored((s) => Object.fromEntries(Object.entries(s).filter(([id]) => id !== current.id)));
    } else {
      if (store === "library") await library.putProfile(fresh);
      setStored((s) => ({ ...s, [fresh.id]: fresh }));
    }
  }, [store, stored, profile.id, profile.material]);
  /**
   * Takes the profiles of a renamed printer along. They keep their ids, so the ratings of its parts still count. A
   * material the new name already has a profile for stays with the old name: nothing is overwritten.
   */
  const renamePrinter = useCallback(
    async (from: string, to: string) => {
      if (store === "loading") throw new Error(i18n.t("error.offline"));
      const all = store === "local" ? Object.values(stored) : await library.listProfiles();
      if (store === "local") showProfiles(movedProfiles(all, from, to));
      else {
        const materials: MaterialChoice[] = [...MATERIALS.map((material) => ({ material })), ...ownMaterials.map((m) => ({ material: m.base, ownMaterial: m.name }))];
        const rated = await library.ratedProfiles();
        const names = materials.map((m) => [{ ...m, printer: from }, { ...m, printer: to }] as const);
        showProfiles(await changeProfiles(library, (now) => [...movedProfiles(now, from, to), ...ratedUnderNewName(now, rated, names)]));
      }
      setNozzle(nozzleOfPrinter(nozzles, from, all), to);
    },
    [store, stored, nozzles, setNozzle, ownMaterials, showProfiles],
  );

  /** Takes the profiles of a renamed own material along, for every printer; they keep their ids like above. */
  const renameMaterial = useCallback(
    async (from: string, to: string) => {
      if (store === "loading") throw new Error(i18n.t("error.offline"));
      if (store === "local") showProfiles(renamedMaterial(Object.values(stored), from, to));
      else {
        const base = findOwnMaterial(ownMaterials, from)?.base ?? material;
        const rated = await library.ratedProfiles();
        const printers = new Set([...PRINTERS, ...currentPrinters().map((p) => p.name), ...savedPrinters, printer]);
        const names = [...printers].map((p) => [{ printer: p, material: base, ownMaterial: from }, { printer: p, material: base, ownMaterial: to }] as const);
        showProfiles(await changeProfiles(library, (now) => [...renamedMaterial(now, from, to), ...ratedUnderNewName(now, rated, names)]));
      }
      setChosen((c) => (c.ownMaterial !== undefined && sameMaterialName(c.ownMaterial, from) ? { ...c, ownMaterial: to } : c));
    },
    [store, stored, ownMaterials, material, printer, savedPrinters, showProfiles],
  );

  return { profile, start, printer, setPrinter, savedPrinters, nozzle, setNozzle, material, ownMaterial, setMaterial, ownMaterials, renameMaterial, saved: !!saved, profiles: stored, saveProfile, resetProfile, renamePrinter, store, error };
}

const DISMISSED_KEY = storageKey("dismissedSuggestions");

/**
 * New clearances suggested by the ratings of parts and test pieces made with this profile, until applied or dismissed.
 * `revision` reloads the feedback after the library changed.
 */
export function useFitSuggestion(profile: FitProfile, store: ProfileStore, revision: number) {
  const [{ feedback, probes: all }, setRatings] = useState<{ feedback: (ProfileFeedback | ProbeRating)[]; probes: ProbeRating[] }>({ feedback: [], probes: [] });
  const [dismissed, setDismissed] = useState<string[]>(() => readJson<string[]>(DISMISSED_KEY, []));
  useEffect(() => {
    if (store !== "library") return;
    let cancelled = false;
    Promise.all([library.profileFeedback(profile.id), library.probeRatings(profile.id)]).then(
      ([parts, probes]) => !cancelled && setRatings({ feedback: byTime<ProfileFeedback | ProbeRating>(parts, probes.filter((p) => p.held === undefined)), probes }),
      () => !cancelled && setRatings({ feedback: [], probes: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [profile.id, store, revision]);
  useEffect(() => void writeJson(DISMISSED_KEY, dismissed), [dismissed]);
  // Whether a fit lasted is no rating of a print: it only counts for its own suggestion.
  const holds = useMemo(() => all.filter((p): p is HeldRating => p.held !== undefined), [all]);
  const probes = useMemo(() => all.filter((p) => p.held === undefined), [all]);
  const suggestion = useMemo(() => {
    const s = suggestProfile(profile, feedback, holds);
    if (!s) return undefined;
    const key = `${profile.id}|${s.changes.map((c) => `${c.mate}.${c.fit}:${c.from}>${c.to}`).join(",")}`;
    // A fit that fitted and then went one way several prints in a row: maybe a new nozzle or another filament.
    const drift = detectDrift(profile, feedback).filter((d) => s.changes.some((c) => c.mate === d.mate && c.fit === d.fit && !c.followsFrom));
    return dismissed.includes(key) ? undefined : { ...s, key, drift };
  }, [profile, feedback, holds, dismissed]);
  const counts = useMemo(() => ratedCounts(feedback), [feedback]);
  const dismiss = (key: string) => setDismissed((d) => [...d.slice(-49), key]);
  /** How many prints with this profile were rated for a fit: what the profile learns from. */
  return { suggestion, dismiss, rated: feedback.length, ratings: feedback, counts, probes, holds };
}
