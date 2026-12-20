/**
 * Security headers and the cross-site request check.
 *
 * Cross-site requests: a web page elsewhere (on the internet, or another app on the same machine, which the browser
 * counts as the same "site" because only the port differs) can make the visitor's browser send POST requests to
 * Partailor. Without a password no cookie is needed for that, and SameSite cookies do not help against other apps on
 * the same machine. So every changing request must come from Partailor's own pages: the browser says so in
 * Sec-Fetch-Site (all current browsers), older ones in the Origin header. Requests without either come from
 * programs, not from web pages, and pass. See the OWASP CSRF Prevention Cheat Sheet (Fetch Metadata).
 */
import { BROWSER_AI_HOSTS, contentSecurityPolicy } from "@partailor/core/csp";
import { hostName } from "./host.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface RequestFacts {
  method: string;
  headers: Record<string, string | string[] | undefined>;
  /** Through Home Assistant Ingress: its proxy may present another Host than the browser used. */
  viaIngress?: boolean;
}

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim();

/** True when a changing request was started by a page of another origin. */
export function isCrossSiteWrite({ method, headers, viaIngress }: RequestFacts): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  const site = first(headers["sec-fetch-site"])?.toLowerCase();
  // "none": typed by the user (bookmark, address bar). Unknown values are ignored, as the spec asks.
  if (site === "same-origin" || site === "none") return false;
  if (site === "same-site" || site === "cross-site") return true;
  if (viaIngress) return false;
  const origin = first(headers.origin);
  if (!origin) return false;
  if (origin === "null") return true;
  let from: string;
  try {
    from = new URL(origin).host;
  } catch {
    return true;
  }
  // Behind a reverse proxy the Host header may be the internal one; the proxy passes the public one along.
  const hosts = [first(headers["x-forwarded-host"]), first(headers.host)].filter((h): h is string => !!h).map(hostWithPort);
  return !hosts.includes(hostWithPort(from));
}

/** "Name:port" in lower case, without a trailing dot, for comparing an Origin with a Host header. */
function hostWithPort(h: string): string {
  const port = /:(\d+)$/.exec(h.trim())?.[1];
  return port ? `${hostName(h)}:${port}` : hostName(h);
}

/** Whether the browser reached the server over HTTPS, directly or through a reverse proxy that terminates it. */
export function viaHttps(headers: RequestFacts["headers"], encrypted: boolean): boolean {
  return encrypted || first(headers["x-forwarded-proto"])?.split(",")[0]?.trim().toLowerCase() === "https";
}

/** The CSP of the pages: the server edition talks only to itself; the copy of Partailor Online under /online/ also
 * calls the AI providers with the visitor's own key. Framing only by itself, for Home Assistant Ingress. */
export function serverCsp(url: string): string {
  const online = /^\/online(\/|$)/.test(url);
  return contentSecurityPolicy({ connect: online ? BROWSER_AI_HOSTS : [], frameAncestors: "'self'" });
}

export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()";
