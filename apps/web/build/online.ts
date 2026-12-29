/**
 * Build-time pieces for the public Partailor Online: the security headers of the static host (Cloudflare reads
 * `_headers`) and the optional Cloudflare Web Analytics beacon. Kept here so they are tested and stay in step:
 * the Content-Security-Policy allows exactly the hosts the page talks to.
 */

// Relative import: the Vite config is bundled on its own and does not resolve workspace TypeScript packages.
import { BROWSER_AI_HOSTS, contentSecurityPolicy as csp } from "../../../packages/core/src/csp";

export const AI_HOSTS = BROWSER_AI_HOSTS;

const BEACON_SCRIPT = "https://static.cloudflareinsights.com";
const BEACON_REPORT = "https://cloudflareinsights.com";

/** A Cloudflare Web Analytics site token (32 hex characters), or undefined when analytics is off. */
export function analyticsToken(raw: string | undefined): string | undefined {
  const token = raw?.trim();
  if (!token) return undefined;
  if (!/^[0-9a-f]{32}$/i.test(token)) throw new Error("VITE_CF_ANALYTICS_TOKEN must be the 32-character site token from Cloudflare Web Analytics");
  return token;
}

export function contentSecurityPolicy(analytics: boolean): string {
  return csp({
    scripts: analytics ? [BEACON_SCRIPT] : [],
    connect: [...AI_HOSTS, ...(analytics ? [BEACON_REPORT] : [])],
    frameAncestors: "'none'",
    upgradeInsecure: true,
  });
}

/** `_headers` for Cloudflare (Workers static assets or Pages). */
export function headersFile(analytics: boolean): string {
  return `# Written by the build (apps/web/build/online.ts). Security headers and caching for Partailor Online.
/*
  Content-Security-Policy: ${contentSecurityPolicy(analytics)}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), serial=()
  Cross-Origin-Opener-Policy: same-origin
  Strict-Transport-Security: max-age=31536000

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache
`;
}

/** The beacon tag for index.html; it sets no cookies and stores nothing on the device. */
export function beaconTag(token: string): string {
  return `<script defer src="${BEACON_SCRIPT}/beacon.min.js" data-cf-beacon='${JSON.stringify({ token, spa: false })}'></script>`;
}

/** The page title: search results and shared links show it, so the public site also says what it is for. */
export const pageTitle = (appName: string, online: boolean) => (online ? `${appName} – 3D-printed parts that fit` : appName);

/** For search engines: there is one page for all languages, so its description is in both. */
const SEARCH_DESCRIPTION = "3D-printed parts that fit the first time, made for your printer's real tolerances. Free. 3D-Druck-Teile, die beim ersten Mal passen: kostenlos und auf Deutsch.";

/** The short description link previews show. */
export const DESCRIPTION = {
  en: "Design 3D-printable parts that fit the first time: OpenSCAD templates sized with your printer's calibrated tolerances.",
  de: "3D-Druck-Teile, die beim ersten Mal passen: OpenSCAD-Vorlagen, abgestimmt auf die gemessenen Toleranzen deines Druckers.",
};

const escapeAttr = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** https URL of the published site with a trailing slash, or undefined when unset or not plain https. */
export function siteUrl(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.search || url.hash || url.username) return undefined;
    return url.href.endsWith("/") ? url.href : url.href + "/";
  } catch {
    return undefined;
  }
}

/**
 * Head tags for link previews (Messages, WhatsApp, Mastodon, …). Previews need absolute URLs, so the Open Graph
 * tags only come with a known site address; the description is always there.
 */
export function previewTags(appName: string, site: string | undefined): string {
  const tags = [`<meta name="description" content="${escapeAttr(SEARCH_DESCRIPTION)}" />`];
  if (site) {
    const image = new URL("og.png", site).href;
    tags.push(
      `<meta property="og:type" content="website" />`,
      `<meta property="og:site_name" content="${escapeAttr(appName)}" />`,
      `<meta property="og:title" content="${escapeAttr(appName)}" />`,
      `<meta property="og:description" content="${escapeAttr(DESCRIPTION.en)}" />`,
      `<meta property="og:url" content="${escapeAttr(site)}" />`,
      `<meta property="og:image" content="${escapeAttr(image)}" />`,
      `<meta property="og:image:width" content="1200" />`,
      `<meta property="og:image:height" content="630" />`,
      `<meta property="og:image:alt" content="${escapeAttr(`${appName}: ${DESCRIPTION.en}`)}" />`,
      `<meta name="twitter:card" content="summary_large_image" />`,
    );
  }
  return tags.map((t) => `    ${t}`).join("\n");
}

/**
 * /.well-known/security.txt (RFC 9116): where to report a security problem, here GitHub's private vulnerability
 * reporting. Helps scanners and hosts tell a real project from a throw-away phishing page.
 */
export function securityTxt(source: string, site: string | undefined, now = new Date()): string {
  const expires = new Date(now);
  expires.setUTCFullYear(expires.getUTCFullYear() + 1);
  const base = source.replace(/\/$/, "");
  return [
    `Contact: ${base}/security/advisories/new`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    "Preferred-Languages: en, de",
    ...(site ? [`Canonical: ${site.replace(/\/$/, "")}/.well-known/security.txt`] : []),
    `Policy: ${base}/blob/main/SECURITY.md`,
    "",
  ].join("\n");
}

/** robots.txt: the app may be indexed; it has nothing to hide and no pages that change data. */
export const ROBOTS_TXT = "User-agent: *\nAllow: /\n";
