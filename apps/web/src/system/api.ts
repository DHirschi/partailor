/** Client for login, password and in-app updates. */
import type { ProbePrint } from "../part/reminders";

export interface AuthStatus {
  passwordSet: boolean;
  loggedIn: boolean;
  /** Opened from outside the home network without a password: Partailor only shows, it changes nothing. */
  outside?: boolean;
  /** The settings file cannot be read: it may have held a password, so Partailor stays locked. */
  damaged?: boolean;
}

export interface UpdateStatus {
  supported: boolean;
  reason?: "no_socket" | "not_in_container" | "pinned_digest" | "home_assistant";
  image?: string;
  available: boolean;
  checkedAt?: string;
  checkError?: string;
  state: "idle" | "pulling" | "restarting" | "failed";
  error?: string;
  lastResult?: { ok: boolean; at: string; message: string };
}

/** The older version the last update left behind, and whether its data can or must go back with it. */
export interface RollbackInfo {
  commit?: string;
  built?: string;
  snapshotAt?: string;
  migrated: boolean;
}

export interface SystemInfo {
  version: string;
  commit?: string;
  built?: string;
  update: UpdateStatus;
  rollback?: RollbackInfo;
}

export interface StoredBackup {
  name: string;
  kind: "daily" | "before-rollback";
  at: string;
  size: number;
}

export interface ServerBackups {
  available: boolean;
  enabled: boolean;
  backups: StoredBackup[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly body: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    ...(body !== undefined ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(data.error ?? `http_${res.status}`), data);
  return data as T;
}

export const authStatus = () => call<AuthStatus>("GET", "api/auth/status");
export const login = (password: string) => call<AuthStatus>("POST", "api/auth/login", { password });
export const logout = () => call<{ ok: boolean }>("POST", "api/auth/logout");
/** Ends every login, this one included. */
export const logoutAll = () => call<{ ok: boolean }>("POST", "api/auth/logout-all");
export const setPassword = (password: string, current?: string) =>
  call<AuthStatus>("PUT", "api/auth/password", { password, ...(current ? { current } : {}) });
export const removePassword = (current: string) => call<AuthStatus>("DELETE", "api/auth/password", { current });

export const systemInfo = (refresh = false) => call<SystemInfo>("GET", `api/system${refresh ? "?refresh=1" : ""}`);
export const startUpdate = () => call<{ ok: boolean }>("POST", "api/system/update");
export const startRollback = (restoreData: boolean) => call<{ ok: boolean; backup?: string }>("POST", "api/system/rollback", { restoreData });
export const serverBackups = () => call<ServerBackups>("GET", "api/backups");
export const setDailyBackups = (enabled: boolean) => call<ServerBackups>("PUT", "api/backups/settings", { enabled });
export const restoreServerBackup = (name: string) => call<import("../library/api").RestoreResult>("POST", `api/backups/${encodeURIComponent(name)}/restore`);
export const health = () => call<{ ok: boolean; commit?: string }>("GET", "api/health");

/** Fired when any API call answers 401: the session ended, so the app shows the login again. */
export const AUTH_REQUIRED = "partailor:auth-required";

export function watchForLogout(): void {
  const original = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const res = await original(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (res.status === 401 && url.includes("api/") && !url.includes("api/auth/")) window.dispatchEvent(new Event(AUTH_REQUIRED));
    return res;
  };
}

/** The filament in the active AMS slot of a printer, read from Home Assistant (add-on only). */
export interface ActiveFilament {
  entity: string;
  label: string;
  type: string;
  name?: string;
  color?: string;
  material?: "PLA" | "PETG" | "ABS/ASA" | "TPU";
  /** Set when it is one of the user's own materials. */
  ownMaterial?: string;
  /** The user chose the material for this filament. */
  remembered?: true;
}
export type FilamentAnswer =
  | { available: false; reason: "not_addon" | "no_api" | "error" }
  | {
      available: true;
      slots: number;
      active: ActiveFilament | null;
      /** The Bambu Lab printers in Home Assistant. */
      printers: { id: string; name: string }[];
      /** The one that belongs to the asked printer, or why there is none. */
      match: string | null;
      why?: "none" | "several" | "off";
      /** The user's choice: an id, "none", or null for automatic. */
      choice: string | null;
      /** The materials the user chose for filaments. */
      filaments: { filament: string; material: string }[];
      /** What the printer is doing and since when (ISO), when Home Assistant says so. */
      print?: PrintState;
    };
export interface PrintState {
  state: "printing" | "finished";
  since: string;
}
export const filament = (printer: string) => call<FilamentAnswer>("GET", `api/filament?printer=${encodeURIComponent(printer)}`);
type FilamentChange =
  | { printer: string; device: string | null }
  | { printer: string; previous: string }
  | { printer: string; filament: string; material: string | null }
  | { printer: string; previousMaterial: string; material: string };
export const changeFilament = (change: FilamentChange) => call<FilamentAnswer>("PUT", "api/filament", change);

/** Exported and not rated yet, as the server keeps it to ask on the phone (Home Assistant add-on only). */
export interface OpenPrint {
  partId: string;
  n: number;
  name: string;
  probe?: ProbePrint;
  at: number;
  /** The printer was done then, and the phones were asked. */
  finished?: string;
  /** Answered on the phone, but not yet for which fit. */
  rating?: "tight" | "loose";
}
export type OpenPrints = { available: false } | { available: true; prints: OpenPrint[]; closed: { partId: string; n: number; at: number }[] };
export const openPrints = () => call<OpenPrints>("GET", "api/prints");
export const tellPrints = (printer: string, prints: OpenPrint[]) => call<OpenPrints>("POST", "api/prints", { printer, prints });
export const closePrint = (partId: string, n?: number) => call<OpenPrints>("POST", "api/prints/close", { partId, n });

/** Which phones Home Assistant asks how a print fitted. */
export type PrintAsk =
  | { available: false }
  | { available: true; reachable: boolean; listening: boolean; phones: string[]; chosen: string[]; testAnswer?: "fits" | "tight" | "loose" };
export const printAsk = () => call<PrintAsk>("GET", "api/print-ask");
export const setPrintAsk = (phones: string[], lang: string) => call<PrintAsk>("PUT", "api/print-ask", { phones, lang });
/** Sensors for Home Assistant's dashboards and automations (add-on only). */
export interface HaSensors {
  available: boolean;
  enabled: boolean;
}
export const haSensors = () => call<HaSensors>("GET", "api/card/sensors");
export const setHaSensors = (enabled: boolean, lang: string) => call<HaSensors>("PUT", "api/card/sensors", { enabled, lang });
export const testPrintAsk = () => call<{ ok: true }>("POST", "api/print-ask/test");

export interface McpState {
  enabled: boolean;
  token?: string;
  /** Whether assistants may read the library. */
  library?: boolean;
}
export const mcpState = () => call<McpState>("GET", "api/mcp");
export const setMcp = (change: { enabled?: boolean; regenerate?: boolean; library?: boolean }) => call<McpState>("PUT", "api/mcp", change);
