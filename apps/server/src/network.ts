/**
 * Whether a request comes from outside the home network. Without a password, such requests may only read:
 * the web app shows a banner and every changing request is refused, until a password is set.
 *
 * The direct peer is trusted only as far as it is private itself: behind a reverse proxy in the home network
 * (Nginx Proxy Manager, Caddy, a Cloudflare tunnel's connector), its X-Forwarded-For tells who the browser was.
 * The list is read from the right, skipping private hops; the first public address is the client. A public direct
 * peer cannot be overruled by a header it sends.
 */
import { isIP } from "node:net";
import { INGRESS_ADDRESS } from "./homeassistant.js";

function ipv4Private(ip: string): boolean {
  const [a, b] = ip.split(".").map(Number) as [number, number];
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
}

/** Loopback, private, link-local and carrier-grade NAT ranges (the latter also used by Tailscale), v4 and v6. */
export function isPrivateAddress(raw: string | undefined): boolean {
  if (!raw) return false;
  let ip = raw.trim().replace(/^\[|\]$/g, "").replace(/%.*$/, "");
  if (/^::ffff:/i.test(ip) && isIP(ip.slice(7)) === 4) ip = ip.slice(7);
  if (ip === INGRESS_ADDRESS) return true;
  const kind = isIP(ip);
  if (kind === 4) return ipv4Private(ip);
  if (kind === 6) {
    const lower = ip.toLowerCase();
    return lower === "::1" || /^f[cd][0-9a-f]{2}:/.test(lower) || /^fe[89ab][0-9a-f]:/.test(lower);
  }
  return false;
}

/** True when the browser behind this request is outside the home network. */
export function fromOutside(remoteAddress: string | undefined, forwardedFor: string | string[] | undefined): boolean {
  if (!remoteAddress) return false;
  if (!isPrivateAddress(remoteAddress)) return true;
  const list = (Array.isArray(forwardedFor) ? forwardedFor.join(",") : (forwardedFor ?? ""))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (let i = list.length - 1; i >= 0; i--) {
    const hop = list[i]!;
    // "1.2.3.4:5678" from some proxies.
    const ip = /^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(hop) ? hop.slice(0, hop.lastIndexOf(":")) : hop;
    // Something that is no address ("unknown", a name): nothing to vouch for the browser being at home.
    if (isIP(ip.replace(/^\[|\]$/g, "")) === 0) return true;
    if (!isPrivateAddress(ip)) return true;
  }
  return false;
}
