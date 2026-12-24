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
  // The connection closes when a newer tab upgrades the database.
  if (name === "VersionError" || (name === "InvalidStateError" && /clos/i.test(message))) return t("error.reload");
  if (name === "SecurityError" || name === "InvalidStateError" || name === "UnknownError") return t("error.storageBlocked");
  if (name === "TypeError" && /fetch|load failed|network/i.test(message)) return t("error.offline");
  if (e instanceof HttpError && e.status >= 500) return t("error.server");
  // An answer of the server with an explanation next to its code.
  const body = (e as { body?: { message?: unknown } } | null)?.body?.message;
  const explained = typeof body === "string" ? body : "";
  if (/not a Partailor backup/.test(message + explained) || name === "SyntaxError") return t("error.notBackup");
  if (/from a newer Partailor/.test(message + explained)) return t("error.newerBackup");
  return explained || message || name || t("error.unknown");
}
