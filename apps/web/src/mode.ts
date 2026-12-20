/**
 * The browser-only build (`npm run build:static`): no server. Parts and profiles stay in this
 * browser (IndexedDB), the AI runs with the user's own key straight from the browser (or in copy mode),
 * and there is no password or update button.
 */
export const STATIC = import.meta.env.VITE_STATIC === "true";

/** The two editions: Partailor Server (self-hosted, with server) and Partailor Online (browser only). */
export const EDITION = STATIC ? "Online" : "Server";
export const APP_NAME = `Partailor ${EDITION}`;

/** The public Partailor Online counts visits with Cloudflare Web Analytics (cookieless) when built with a token. */
export const ANALYTICS = STATIC && !!import.meta.env.VITE_CF_ANALYTICS_TOKEN?.trim();

/** Where the source code is (AGPL-3.0 asks network services to offer it to their users). */
export const SOURCE_URL = import.meta.env.VITE_SOURCE_URL?.trim() || "https://github.com/dhirschi/partailor";

/**
 * Where people can support Partailor (Ko-fi). Empty: no support link anywhere. A fork sets its own with
 * VITE_SUPPORT_URL, or "none" to show none.
 */
const SUPPORT_DEFAULT = "https://ko-fi.com/partailor";
const supportEnv = import.meta.env.VITE_SUPPORT_URL?.trim();
export const SUPPORT_URL = supportEnv === "none" ? "" : supportEnv || SUPPORT_DEFAULT;

/**
 * Name of a browser-storage entry. The browser-only build uses its own names, so it can run next to a
 * server install on the same address (served under /online/) without mixing up drafts and settings.
 */
export const storageKey = (name: string) => (STATIC ? "partailor-online." : "partailor.") + name;
