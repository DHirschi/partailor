/**
 * Logins, one per device, so each can be ended on its own. The browser holds a random token; the data directory only
 * its hash and when it was last used (sessions.json, file mode 600). A login ends after SESSION_DAYS without use.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dataDir, writeFileWhole } from "./settings.js";

export const SESSION_DAYS = 90;
const DAY = 864e5;
/** Oldest ones go first past this many. */
const MAX_SESSIONS = 200;

/** Token hash to the time of last use (ms). */
type Sessions = Map<string, number>;

const file = () => path.join(dataDir(), "sessions.json");
const hash = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

/** A missing or damaged file means no logins: everyone logs in again. */
function read(): Sessions {
  try {
    const raw = JSON.parse(fs.readFileSync(file(), "utf8")) as Record<string, unknown>;
    return new Map(Object.entries(raw ?? {}).filter((e): e is [string, number] => typeof e[1] === "number"));
  } catch {
    return new Map();
  }
}

function write(sessions: Sessions, now: number) {
  const live = [...sessions].filter(([, seen]) => now - seen <= SESSION_DAYS * DAY).sort((a, b) => b[1] - a[1]);
  writeFileWhole(file(), JSON.stringify(Object.fromEntries(live.slice(0, MAX_SESSIONS))));
}

export function createSession(now = Date.now()): string {
  const token = crypto.randomBytes(32).toString("base64url");
  write(read().set(hash(token), now), now);
  return token;
}

/** Whether a login is valid. Using it extends it; that is written once a day, and then `renewed` is true. */
export function useSession(token: string | undefined, now = Date.now()): { valid: boolean; renewed: boolean } {
  if (!token) return { valid: false, renewed: false };
  const sessions = read();
  const key = hash(token);
  const seen = sessions.get(key);
  if (seen === undefined || now - seen > SESSION_DAYS * DAY) return { valid: false, renewed: false };
  if (now - seen < DAY) return { valid: true, renewed: false };
  try {
    write(sessions.set(key, now), now);
    return { valid: true, renewed: true };
  } catch {
    return { valid: true, renewed: false }; // disk full: the login itself still holds
  }
}

export function endSession(token: string | undefined): void {
  const sessions = read();
  if (token && sessions.delete(hash(token))) write(sessions, Date.now());
}

export function endAllSessions(): void {
  fs.rmSync(file(), { force: true });
}
