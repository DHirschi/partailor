/**
 * Browser storage from before the app was renamed: copies "print2fit.*" keys to "partailor.*" once,
 * so drafts, chat, language and settings survive the rename. Imported first in main.tsx.
 */
import { STATIC } from "./mode";

const OLD = "print2fit.";
const NEW = "partailor.";

try {
  // The browser-only build keeps its own entries and leaves the installed app's alone.
  if (!STATIC) for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(OLD)) continue;
    const next = NEW + key.slice(OLD.length);
    if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(key)!);
    localStorage.removeItem(key);
  }
} catch {
  // Storage unavailable (private mode): nothing to carry over.
}
