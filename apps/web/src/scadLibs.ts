/**
 * The user's own OpenSCAD libraries, shared by every component: the list is loaded once and kept in memory, a
 * library's files only when some code needs them.
 */
import { includedPaths, isSingleFile, libsPrompt, loadUsedLibs, mountedFiles, scadLibKey, type ScadLib, type ScadLibSummary } from "@partailor/core";
import { useSyncExternalStore } from "react";
import { library, LOCAL_FALLBACK, RETRY_MS } from "./library/api";

let libs: ScadLibSummary[] = [];
/** Goes up whenever a library changed, so parts that use one are rendered again. */
let revision = 0;
/** Settles once the list was asked for, whether it came or not. */
let first: Promise<void> | undefined;
const files = new Map<string, Promise<ScadLib | undefined>>();
const listeners = new Set<() => void>();

function set(next: ScadLibSummary[], changed = true) {
  libs = [...next].sort((a, b) => a.name.localeCompare(b.name));
  files.clear();
  if (changed) revision++;
  listeners.forEach((l) => l());
}

/** Loads the list (again, e.g. after a backup was restored). */
export function loadScadLibs(): Promise<void> {
  const load = (again: boolean): Promise<void> =>
    library.listScadLibs().then(
      (list) => set(list, again),
      () => {
        // A server that does not answer is asked again; parts are rendered without the libraries meanwhile.
        if (!LOCAL_FALLBACK) setTimeout(() => void load(true), RETRY_MS);
      },
    );
  return (first = load(first !== undefined));
}

const ready = () => first ?? loadScadLibs();
const subscribe = (l: () => void) => {
  listeners.add(l);
  void ready();
  return () => void listeners.delete(l);
};

export function useScadLibs(): ScadLibSummary[] {
  return useSyncExternalStore(subscribe, () => libs, () => libs);
}

const BUILT_IN = /^(BOSL2\/|(partailor|partailor_profile|print2fit)\.scad$)/;
const needsOwn = (code: string) => includedPaths(code).some((p) => !BUILT_IN.test(p));

/** Changes when a library changed, for code that includes one; else always 0. */
export function useScadLibsRevision(code: string): number {
  const now = useSyncExternalStore(subscribe, () => revision, () => revision);
  return now && needsOwn(code) ? now : 0;
}

function load(name: string): Promise<ScadLib | undefined> {
  const known = files.get(name);
  if (known) return known;
  const loading = library.getScadLib(name).catch(() => {
    files.delete(name); // tried again next time
    return undefined;
  });
  files.set(name, loading);
  return loading;
}

/** The own libraries this code needs. */
export async function usedScadLibs(code: string): Promise<ScadLib[]> {
  if (!needsOwn(code)) return [];
  await ready();
  return loadUsedLibs(code, libs.map((l) => l.name), load);
}

/** Their files, for a render. */
export const scadFilesFor = async (code: string): Promise<Record<string, string>> => mountedFiles(await usedScadLibs(code));

/** Every file of the own libraries that code can include. */
export async function scadLibFiles(): Promise<string[]> {
  await ready();
  return libs.flatMap((l) => (isSingleFile(l.name) ? [l.name] : l.paths.filter((p) => /\.scad$/i.test(p)).map((p) => `${l.name}/${p}`)));
}

/** What the AI is told about the libraries it may use (Partailor Online; the server does this itself). */
export async function ownLibsPrompt(): Promise<string> {
  await ready();
  const shared = await Promise.all(libs.filter((l) => l.ai).map((l) => load(l.name)));
  return libsPrompt(shared.filter((l) => l !== undefined));
}

export const findScadLib = (name: string) => libs.find((l) => scadLibKey(l.name) === scadLibKey(name));

/** Adds a library or replaces the one of that name; rejects with the reason on bad input. */
export async function saveScadLib(lib: Pick<ScadLib, "name" | "files" | "ai">): Promise<void> {
  const saved = await library.putScadLib(lib);
  set([...libs.filter((l) => scadLibKey(l.name) !== scadLibKey(saved.name)), saved]);
}

export async function shareWithAi(name: string, ai: boolean): Promise<void> {
  await library.setScadLibAi(name, ai);
  set(libs.map((l) => (l.name === name ? { ...l, ai } : l)), false);
}

export async function deleteScadLib(name: string): Promise<void> {
  await library.deleteScadLib(name);
  set(libs.filter((l) => l.name !== name));
}

/** Splits the libraries of an imported zip: those to offer, and those there already with other files. */
export async function compareScadLibs(found: readonly Pick<ScadLib, "name" | "files">[]): Promise<{ missing: Pick<ScadLib, "name" | "files">[]; different: string[] }> {
  await ready();
  const missing: Pick<ScadLib, "name" | "files">[] = [];
  const different: string[] = [];
  for (const lib of found) {
    const own = findScadLib(lib.name);
    if (!own) missing.push(lib);
    else {
      const have = (await load(own.name))?.files ?? {};
      if (Object.entries(lib.files).some(([path, text]) => have[path] !== text)) different.push(own.name);
    }
  }
  return { missing, different };
}
