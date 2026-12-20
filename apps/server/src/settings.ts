/**
 * Local settings. The Anthropic API key comes from ANTHROPIC_API_KEY or is
 * stored in the data directory (file mode 600); it is never sent to the browser.
 * The same holds for the key of an OpenAI-compatible provider.
 */
import fs from "node:fs";
import path from "node:path";

import { DESIGN_MODELS, EFFORTS, looksLikeApiKey, PROVIDERS, type DesignModel, type Effort, type Provider } from "@partailor/core/design";

export { DESIGN_MODELS, EFFORTS, looksLikeApiKey, PROVIDERS, type DesignModel, type Effort, type Provider };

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
  /** Signs session cookies; replaced whenever the password changes, which logs everyone out. */
  sessionSecret?: string;
  /** Past this many US dollars of AI design per day, Partailor asks before each further request; none when absent. */
  dailyWarnUsd?: number;
  /** Nightly backup files in <data>/backups; on when absent. */
  dailyBackups?: boolean;
  /** The MCP server for AI assistants at /mcp; off when absent. */
  mcpEnabled?: boolean;
  /** Bearer token the MCP server asks for; made when it is first switched on. */
  mcpToken?: string;
}

/** The model and effort design turns run with. */
export function designConfig(): { model: DesignModel; effort: Effort } {
  const s = readSettings();
  return {
    model: DESIGN_MODELS.includes(s.designModel as DesignModel) ? s.designModel! : DESIGN_MODELS[0],
    effort: EFFORTS.includes(s.designEffort as Effort) ? s.designEffort! : "high",
  };
}

export function dataDir(): string {
  return process.env.PARTAILOR_DATA_DIR ?? process.env.PRINT2FIT_DATA_DIR ?? path.resolve(process.cwd(), "data");
}

const file = () => path.join(dataDir(), "settings.json");

export function readSettings(): StoredSettings {
  try {
    return JSON.parse(fs.readFileSync(file(), "utf8")) as StoredSettings;
  } catch {
    return {};
  }
}

/**
 * Writes the whole file at once (temporary file, then rename): a crash midway must not leave a broken file,
 * which would read as "no password set".
 */
export function writeSettings(s: StoredSettings): void {
  fs.mkdirSync(dataDir(), { recursive: true });
  const tmp = `${file()}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file());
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
