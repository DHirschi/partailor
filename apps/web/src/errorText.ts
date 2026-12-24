import i18n from "i18next";
import { HttpError } from "./library/api";

/**
 * What went wrong, for the person using the app. Some browser errors have no text at all (a full IndexedDB) and
 * others only a technical one, so the common ones get their own words.
 */
export function errorText(e: unknown): string {
  const t = i18n.t.bind(i18n);
  const { name, message = "" } = (e ?? {}) as Partial<Error>;
  if (name === "QuotaExceededError") return t("error.storageFull");
  if (name === "VersionError") return t("error.reload");
  if (name === "TypeError" && /fetch|load failed|network/i.test(message)) return t("error.offline");
  if (e instanceof HttpError && e.status >= 500) return t("error.server");
  if (/not a Partailor backup/.test(message) || name === "SyntaxError") return t("error.notBackup");
  if (/from a newer Partailor/.test(message)) return t("error.newerBackup");
  // An answer of the server with an explanation next to its code.
  const explained = (e as { body?: { message?: unknown } } | null)?.body?.message;
  if (typeof explained === "string" && explained) return explained;
  return message || name || t("error.unknown");
}
