/**
 * The library the app uses. By default it lives on the server (SQLite, reached over HTTP); a build
 * with `VITE_LIBRARY=browser` keeps it in this browser's IndexedDB instead. Both implement the
 * same `LibraryStore` interface from @partailor/core. The browser-only build always uses IndexedDB.
 */
import { ConflictError } from "@partailor/core";
import { STATIC } from "../mode";
import type { Backup, CostSettings, CustomPrinter, Feedback, FitProfile, LibraryStore, OwnMaterial, Part, PartSummary, ProbeRating, ProfileFeedback, RestoreResult, ScadLib, ScadLibSummary, Version, VersionInput } from "@partailor/core";

export { PRINT_RATINGS as RATINGS } from "@partailor/core";
export type {
  Feedback,
  FeedbackRating as Rating,
  Part,
  PartSummary,
  ProbeRating,
  ProfileFeedback,
  RestoreResult,
  Version,
  VersionInput,
  VersionSummary,
} from "@partailor/core";

export interface AppLibrary extends LibraryStore {
  /** Where the library is kept. */
  readonly kind: "server" | "browser";
  /** Image source for a version's preview (only for versions with `hasThumbnail`). */
  thumbnailSrc(id: string, n: number): string | Promise<string | undefined>;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method ?? "GET",
    ...(init?.body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(init.body) } : {}),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
    throw new HttpError(res.status, body.message ?? body.error ?? `HTTP ${res.status}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** A 404 means "no such part/version" and becomes `fallback`. */
async function orMissing<T, F>(p: Promise<T>, fallback: F): Promise<T | F> {
  try {
    return await p;
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return fallback;
    throw e;
  }
}

const enc = encodeURIComponent;
const part = (id: string) => `api/parts/${enc(id)}`;

/** The library on the server. */
export const serverLibrary: AppLibrary = {
  kind: "server",
  listProfiles: () => call<FitProfile[]>("api/profiles"),
  putProfile: (p, seen) =>
    call<FitProfile>(`api/profiles/${enc((p as FitProfile).id)}`, { method: "PUT", body: { ...(p as FitProfile), seen } }).catch((e: unknown) => {
      throw e instanceof HttpError && e.status === 409 ? new ConflictError(e.message) : e;
    }),
  ratedProfiles: () => call<string[]>("api/rated-profiles"),
  deleteProfile: (id) => orMissing(call<void>(`api/profiles/${enc(id)}`, { method: "DELETE" }).then(() => true), false),
  listPrinters: () => call<CustomPrinter[]>("api/printers"),
  putPrinter: (p) => call<CustomPrinter>(`api/printers/${enc((p as CustomPrinter).name)}`, { method: "PUT", body: p }),
  deletePrinter: (name) => orMissing(call<void>(`api/printers/${enc(name)}`, { method: "DELETE" }).then(() => true), false),
  listMaterials: () => call<OwnMaterial[]>("api/materials"),
  putMaterial: (m) => call<OwnMaterial>(`api/materials/${enc((m as OwnMaterial).name)}`, { method: "PUT", body: m }),
  deleteMaterial: (name) => orMissing(call<void>(`api/materials/${enc(name)}`, { method: "DELETE" }).then(() => true), false),
  listScadLibs: () => call<ScadLibSummary[]>("api/scad-libs"),
  getScadLib: (name) => orMissing(call<ScadLib>(`api/scad-libs/${enc(name)}`), undefined),
  putScadLib: (l) => call<ScadLibSummary>(`api/scad-libs/${enc((l as ScadLib).name)}`, { method: "PUT", body: l }),
  setScadLibAi: (name, ai) => orMissing(call<void>(`api/scad-libs/${enc(name)}`, { method: "PATCH", body: { ai } }).then(() => true), false),
  deleteScadLib: (name) => orMissing(call<void>(`api/scad-libs/${enc(name)}`, { method: "DELETE" }).then(() => true), false),
  partsUsingScadLib: (name) => call<{ id: string; name: string }[]>(`api/scad-libs/${enc(name)}/parts`),
  getCosts: () => call<CostSettings>("api/costs"),
  putCosts: (c) => call<CostSettings>("api/costs", { method: "PUT", body: c }),

  listParts: (q = "") => call<PartSummary[]>(`api/parts${q ? `?q=${enc(q)}` : ""}`),
  createPart: (name, v) => call<{ id: string; n: number }>("api/parts", { method: "POST", body: { name, ...v } }),
  addVersion: (id, v: VersionInput) => orMissing(call<{ n: number }>(`${part(id)}/versions`, { method: "POST", body: v }).then((r) => r.n), undefined),
  getPart: (id) => orMissing(call<Part>(part(id)), undefined),
  getVersion: (id, n) => orMissing(call<Version>(`${part(id)}/versions/${n}`), undefined),
  thumbnail: async (id, n) => {
    const res = await fetch(`${part(id)}/versions/${n}/thumbnail.png`);
    if (!res.ok) return undefined;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return `data:image/png;base64,${btoa(bin)}`;
  },
  thumbnailSrc: (id, n) => `${part(id)}/versions/${n}/thumbnail.png`,
  renamePart: (id, name) => orMissing(call<Part>(part(id), { method: "PATCH", body: { name } }).then(() => true), false),
  setTags: (id, tags) => orMissing(call<Part>(part(id), { method: "PATCH", body: { tags } }).then(() => true), false),
  deletePart: (id) => orMissing(call<void>(part(id), { method: "DELETE" }).then(() => true), false),

  addFeedback: (id, n, input) => orMissing(call<Feedback>(`${part(id)}/versions/${n}/feedback`, { method: "POST", body: input }), undefined),
  deleteFeedback: (id, fid) => orMissing(call<void>(`${part(id)}/feedback/${fid}`, { method: "DELETE" }).then(() => true), false),
  profileFeedback: (profileId) => call<ProfileFeedback[]>(`api/profiles/${enc(profileId)}/feedback`),
  addProbeRating: (profileId, input) => call<ProbeRating>(`api/profiles/${enc(profileId)}/probe-ratings`, { method: "POST", body: input }),
  deleteProbeRating: (id) => orMissing(call<void>(`api/probe-ratings/${enc(id)}`, { method: "DELETE" }).then(() => true), false),
  probeRatings: (profileId) => call<ProbeRating[]>(`api/profiles/${enc(profileId)}/probe-ratings`),

  exportBackup: () => call<Backup>("api/backup"),
  restoreBackup: (b) => call<RestoreResult>("api/backup", { method: "POST", body: b }),
};

/** The library in this browser (IndexedDB), opened on first use. */
function browserLibrary(): AppLibrary {
  const open = () => {
    const opened = import("./browser").then((m) => m.BrowserLibrary.open());
    opened.catch(() => (lib = undefined)); // tried again next time
    return opened;
  };
  let lib: ReturnType<typeof open> | undefined;
  const use = <K extends keyof LibraryStore>(k: K) =>
    (async (...args: unknown[]) => {
      const run = async () => {
        const l = await (lib ??= open());
        return (l[k] as (...a: unknown[]) => unknown).apply(l, args);
      };
      try {
        return await run();
      } catch (e) {
        // Another tab deleted or upgraded the database, which closed this connection: open it again once.
        if ((e as Error)?.name !== "InvalidStateError") throw e;
        lib = undefined;
        return run();
      }
    }) as unknown as LibraryStore[K];
  return {
    kind: "browser",
    listProfiles: use("listProfiles"),
    putProfile: use("putProfile"),
    deleteProfile: use("deleteProfile"),
    ratedProfiles: use("ratedProfiles"),
    listPrinters: use("listPrinters"),
    putPrinter: use("putPrinter"),
    deletePrinter: use("deletePrinter"),
    listMaterials: use("listMaterials"),
    putMaterial: use("putMaterial"),
    deleteMaterial: use("deleteMaterial"),
    listScadLibs: use("listScadLibs"),
    getScadLib: use("getScadLib"),
    putScadLib: use("putScadLib"),
    setScadLibAi: use("setScadLibAi"),
    deleteScadLib: use("deleteScadLib"),
    partsUsingScadLib: use("partsUsingScadLib"),
    getCosts: use("getCosts"),
    putCosts: use("putCosts"),
    listParts: use("listParts"),
    createPart: use("createPart"),
    addVersion: use("addVersion"),
    getPart: use("getPart"),
    getVersion: use("getVersion"),
    thumbnail: use("thumbnail"),
    thumbnailSrc: (id: string, n: number) => use("thumbnail")(id, n),
    renamePart: use("renamePart"),
    setTags: use("setTags"),
    deletePart: use("deletePart"),
    addFeedback: use("addFeedback"),
    deleteFeedback: use("deleteFeedback"),
    profileFeedback: use("profileFeedback"),
    addProbeRating: use("addProbeRating"),
    deleteProbeRating: use("deleteProbeRating"),
    probeRatings: use("probeRatings"),
    exportBackup: use("exportBackup"),
    restoreBackup: use("restoreBackup"),
  };
}

export const library: AppLibrary = STATIC || import.meta.env.VITE_LIBRARY === "browser" ? browserLibrary() : serverLibrary;

/** Without a library (plain `vite` dev, a browser that blocks IndexedDB) localStorage is used instead. */
export const LOCAL_FALLBACK = library.kind === "browser" || import.meta.env.DEV;
/** How long until a server that did not answer is asked again. */
export const RETRY_MS = 3000;
