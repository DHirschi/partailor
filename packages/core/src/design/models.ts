import Anthropic from "@anthropic-ai/sdk";

/** The Claude models and effort levels the design chat offers; the first model is the default. */
export const DESIGN_MODELS = ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5"] as const;
export type DesignModel = (typeof DESIGN_MODELS)[number];

/** A model as stored or sent by an older version: the offered one, or the current one of the same family. */
export function currentModel(model: unknown): DesignModel | undefined {
  const family = typeof model === "string" ? /^claude-(opus|sonnet|haiku)-/.exec(model)?.[0] : undefined;
  return family ? DESIGN_MODELS.find((m) => m.startsWith(family)) : undefined;
}

/**
 * The model after this one in DESIGN_MODELS, for when Anthropic has retired it (models get at least 60 days'
 * notice, but an install that is not updated in time still asks for the old one).
 */
export function nextModel(model: string): DesignModel | undefined {
  const i = DESIGN_MODELS.indexOf(currentModel(model) as DesignModel);
  return i >= 0 ? DESIGN_MODELS[i + 1] : undefined;
}

/** The API no longer knows the requested model (retired, renamed, or never there, e.g. a typo for another AI). */
export function isModelGone(e: unknown): boolean {
  if (!(e instanceof Anthropic.APIError)) return false;
  const body = e.error as { error?: { type?: string; message?: string } } | undefined;
  const detail = body?.error?.message ?? e.message;
  if (!/model/i.test(detail)) return false;
  if (e.status === 404) return true;
  return e.status === 400 && /deprecated|retired|no longer (available|supported)|end.of.life|does not exist|not found/i.test(detail);
}

/**
 * The model to ask instead after this error, if any: the next one for a retired model, and Opus 5.5 where the
 * account's zero data retention rules out Opus 5.6 (the only offered model that needs 30 days of retention).
 */
export function replacementModel(e: unknown, model: string): string | undefined {
  if (isModelGone(e)) return nextModel(model);
  if (model !== "claude-opus-5-6" || !(e instanceof Anthropic.APIError) || e.status !== 400) return undefined;
  return /retention|\bZDR\b/i.test(e.message) ? "claude-opus-5-5" : undefined;
}

export const EFFORTS = ["low", "medium", "high"] as const;
export type Effort = (typeof EFFORTS)[number];

export const PROVIDERS = ["anthropic", "openai"] as const;
export type Provider = (typeof PROVIDERS)[number];

/** The shape of an Anthropic API key (a format check only; the API decides whether it works). */
export function looksLikeApiKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key.trim());
}
