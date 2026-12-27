/**
 * Local settings. The Anthropic API key comes from ANTHROPIC_API_KEY or is
 * stored in the data directory (file mode 600); it is never sent to the browser.
 * The same holds for the key of an OpenAI-compatible provider.
 */
import fs from "node:fs";
import path from "node:path";

import { currentModel, DESIGN_MODELS, EFFORTS, looksLikeApiKey, PROVIDERS, type DesignModel, type Effort, type Provider } from "@partailor/core/design";

export { currentModel, DESIGN_MODELS, EFFORTS, looksLikeApiKey, PROVIDERS, type DesignModel, type Effort, type Provider };

/** An OpenAI-compatible API (OpenAI, Mistral, OpenRouter, Ollama, …). */
export interface OpenAISettings {
  baseUrl: string;
  apiKey?: string;
  model: string;
  vision: boolean;
}

export interface StoredSettings {
  /** Which API design turns use; Anthropic when absent. */
  provider?: Provider;
  openai?: OpenAISettings;
  anthropicApiKey?: string;
  designModel?: DesignModel;
  designEffort?: Effort;
  /** Whether render previews go to the model (costs tokens); on when absent. */
  designPreviews?: boolean;
  /** scrypt hash of the app password; no password when absent. */
  passwordHash?: string;
  /** Signed the logins of older versions; still written, so going back to one of them works. */
  sessionSecret?: string;
  /** Past this many US dollars of AI design per day, Partailor asks before each further request; none when absent. */
  dailyWarnUsd?: number;
  /** Nightly backup files in <data>/backups; on when absent. */
  dailyBackups?: boolean;
  /** The MCP server for AI assistants at /mcp; off when absent. */
  mcpEnabled?: boolean;
  /** Bearer token the MCP server asks for; made when it is first switched on. */
  mcpToken?: string;
  /** Whether assistants may list and open the parts in the library; off when absent. */
  mcpLibrary?: boolean;
  /** Home Assistant add-on: which of its printers (device id, or "none") belongs to a profile's printer; by lower-case name. */
  amsPrinters?: Record<string, string>;
  /** Home Assistant add-on: the material the user chose for a filament in the AMS; by the filament's lower-case name. */
  amsFilaments?: Record<string, { filament: string; material: string }>;
  /** Home Assistant add-on: the phones asked how a print fitted (services notify.mobile_app_…), and in which language; none when absent. */
  printAsk?: { phones: string[]; lang: "en" | "de" };
  /** Home Assistant add-on: sensors for the dashboard and automations, named in this language; none when absent. */
  haSensors?: { lang: "en" | "de" };
}

/** The model and effort design turns run with. */
export function designConfig(): { model: DesignModel; effort: Effort } {
  const s = readSettings();
  return {
    model: currentModel(s.designModel) ?? DESIGN_MODELS[0],
    effort: EFFORTS.includes(s.designEffort as Effort) ? s.designEffort! : "high",
  };
}

export function dataDir(): string {
  return process.env.PARTAILOR_DATA_DIR ?? process.env.PRINT2FIT_DATA_DIR ?? path.resolve(process.cwd(), "data");
}

const file = () => path.join(dataDir(), "settings.json");

/** The settings; undefined when there is a file that cannot be read. Only a missing file means "nothing set yet". */
function load(): StoredSettings | undefined {
  let text: string;
  try {
    text = fs.readFileSync(file(), "utf8");
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? {} : undefined;
  }
  try {
    const s: unknown = JSON.parse(text);
    return s && typeof s === "object" && !Array.isArray(s) ? (s as StoredSettings) : undefined;
  } catch {
    return undefined;
  }
}

/** True when settings.json is there but unreadable: it may have held a password, so Partailor stays locked. */
export const settingsDamaged = (): boolean => load() === undefined;

/** The stored settings; empty when the file is damaged, so check `settingsDamaged` before trusting a missing password. */
export const readSettings = (): StoredSettings => load() ?? {};

/** Saving over a damaged file would lift the password it may have held. */
export class SettingsDamagedError extends Error {
  constructor() {
    super("settings.json is damaged");
  }
}

/**
 * Writes the whole file at once (temporary file, then rename): a crash midway must not leave a broken file.
 */
export function writeFileWhole(target: string, text: string): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, { mode: 0o600, flush: true });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, target);
}

export function writeSettings(s: StoredSettings): void {
  if (settingsDamaged()) throw new SettingsDamagedError();
  writeFileWhole(file(), JSON.stringify(s, null, 2));
}

/** Puts a damaged settings file aside, so new settings can be saved. Only when the user resets or sets the password. */
export function setDamagedAside(): void {
  if (!settingsDamaged()) return;
  fs.renameSync(file(), path.join(dataDir(), `settings.damaged-${new Date().toISOString().replace(/[:.]/g, "-")}.json`));
}

export type KeySource = "env" | "settings" | null;

export function apiKey(): { key?: string; source: KeySource } {
  if (process.env.ANTHROPIC_API_KEY) return { key: process.env.ANTHROPIC_API_KEY, source: "env" };
  const stored = readSettings().anthropicApiKey;
  return stored ? { key: stored, source: "settings" } : { source: null };
}


export function provider(): Provider {
  return readSettings().provider === "openai" ? "openai" : "anthropic";
}

/** The OpenAI-compatible connection, when one is set up. */
export function openaiSettings(): OpenAISettings | undefined {
  const o = readSettings().openai;
  return o && typeof o.baseUrl === "string" && typeof o.model === "string" && o.model ? { ...o, vision: o.vision !== false } : undefined;
}
