import Anthropic from "@anthropic-ai/sdk";
import { DesignError } from "./agent.js";
import { isModelGone } from "./models.js";

/**
 * Error codes the chat explains to the user. "internal" means a bug in Partailor; everything else is
 * something the user can act on (or wait out).
 */
export type DesignErrorCode =
  | DesignError["code"]
  | "auth"
  | "permission"
  | "credit"
  | "rate_limit"
  | "overloaded"
  | "server"
  | "connection"
  | "bad_request"
  | "model_gone"
  | "api"
  | "internal";

export interface ClassifiedError {
  code: DesignErrorCode;
  /** A short, readable detail (the API's own message without the JSON around it). */
  detail: string;
}

export function classifyError(e: unknown): ClassifiedError {
  if (e instanceof DesignError) return { code: e.code, detail: e.message };
  if (e instanceof Anthropic.APIConnectionError) return { code: "connection", detail: e.message };
  if (e instanceof Anthropic.APIError) {
    const body = e.error as { error?: { type?: string; message?: string } } | undefined;
    const type = body?.error?.type ?? "";
    // The HTML error page of a proxy in between says nothing useful.
    const detail = body?.error?.message ?? (/<(!doctype|html|head|body)\b/i.test(e.message) ? `HTTP ${e.status}` : e.message);
    if (/credit balance|billing|purchase credits/i.test(detail) || type === "billing_error") return { code: "credit", detail };
    if (isModelGone(e)) return { code: "model_gone", detail };
    if (e.status === 401) return { code: "auth", detail };
    if (e.status === 403) return { code: "permission", detail };
    if (e.status === 429) return { code: "rate_limit", detail };
    if (e.status === 529 || type === "overloaded_error") return { code: "overloaded", detail };
    if (e.status !== undefined && e.status >= 500) return { code: "server", detail };
    if (e.status === 400) return { code: "bad_request", detail };
    return { code: "api", detail };
  }
  return { code: "internal", detail: e instanceof Error ? e.message : String(e) };
}

/** Codes where sending the same message again may well work. */
export const RETRYABLE: ReadonlySet<DesignErrorCode> = new Set(["rate_limit", "overloaded", "server", "connection", "api", "no_reply"]);
