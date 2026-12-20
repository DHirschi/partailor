/**
 * The Content-Security-Policy of the web app, shared by the static Partailor Online build (`_headers`) and the
 * server, so both allow exactly what the page needs: its own scripts plus WebAssembly for OpenSCAD, no inline or
 * foreign scripts, and network calls only to itself and, where the browser talks to them, the AI providers.
 */

/** AI providers the browser of Partailor Online calls directly with the user's own key. */
export const BROWSER_AI_HOSTS = ["https://api.anthropic.com", "https://api.openai.com", "https://openrouter.ai"] as const;

export interface CspOptions {
  /** Hosts besides the page itself that scripts may call (fetch, XHR). */
  connect?: readonly string[];
  /** Hosts besides the page itself that scripts may be loaded from. */
  scripts?: readonly string[];
  /** Who may show the page in a frame: "'none'", or "'self'" for Home Assistant Ingress. */
  frameAncestors: "'none'" | "'self'";
  /** Load every resource over HTTPS; only for a site that is served over HTTPS. */
  upgradeInsecure?: boolean;
}

export function contentSecurityPolicy(o: CspOptions): string {
  const extra = (hosts: readonly string[] | undefined) => (hosts?.length ? ` ${hosts.join(" ")}` : "");
  return [
    "default-src 'self'",
    // OpenSCAD runs as WebAssembly; no eval, no inline scripts.
    `script-src 'self' 'wasm-unsafe-eval'${extra(o.scripts)}`,
    // React sets style attributes (3D view, sliders).
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${extra(o.connect)}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    `frame-ancestors ${o.frameAncestors}`,
    ...(o.upgradeInsecure ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
