/**
 * Share links: the part travels in the URL after "#", so no server sees or stores it (works the same in Partailor
 * Online and Server). Templates send their id and the changed values; other parts their code, compressed.
 * The fit profile is not shared: whoever opens the link gets the sizes for their own printer.
 */
import { parseCustomizer, type ScadValue } from "@partailor/core";
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";

export interface SharedPart {
  /** Template id, when the code is an unchanged template. */
  template?: string;
  code?: string;
  values: Record<string, ScadValue>;
  name?: string;
}

/** Longer links are refused (e.g. an adapted STL carries its mesh in the code). */
export const MAX_LINK = 16000;
/** Up to this length a QR code stays easy to scan on a phone screen. */
export const MAX_QR = 1400;

const PREFIX = "#p=";

/** Values that differ from the code's defaults: they are all a link needs. */
export function changedValues(code: string, values: Record<string, ScadValue>): Record<string, ScadValue> {
  const out: Record<string, ScadValue> = {};
  for (const p of parseCustomizer(code)) {
    const v = values[p.name];
    if (v !== undefined && JSON.stringify(v) !== JSON.stringify(p.default)) out[p.name] = v;
  }
  return out;
}

/** What to share for this code: a template reference if the code is one of the templates, else the code itself. */
export function sharedPart(code: string, values: Record<string, ScadValue>, templates: { id: string; code: string }[], name?: string): SharedPart {
  const tpl = templates.find((t) => same(t.code, code));
  const changed = changedValues(code, values);
  return tpl ? { template: tpl.id, values: changed } : { code, values: changed, ...(name ? { name } : {}) };
}

/** The values of a template's link for today's template: some of its parameters had other names when the link was made. */
export function currentValues(template: string, values: Record<string, ScadValue>): Record<string, ScadValue> {
  if (template !== "magnetHolder") return values;
  // Until December 2026 the magnet had two sliders instead of a list of sizes.
  const { magnet_d, magnet_h, ...rest } = values;
  if (magnet_d === undefined && magnet_h === undefined) return values;
  return { ...rest, magnet: "custom", ...(magnet_d === undefined ? {} : { custom_d: magnet_d }), ...(magnet_h === undefined ? {} : { custom_h: magnet_h }) };
}

const same = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

export function encodeShare(part: SharedPart): string {
  const json = JSON.stringify({ v: 1, ...(part.template ? { t: part.template } : {}), ...(part.code ? { c: part.code } : {}), ...(part.name ? { n: part.name } : {}), ...(Object.keys(part.values).length ? { p: part.values } : {}) });
  return toBase64Url(deflateSync(strToU8(json), { level: 9 }));
}

export function decodeShare(payload: string): SharedPart | undefined {
  try {
    const data = JSON.parse(strFromU8(inflateSync(fromBase64Url(payload)))) as { v?: number; t?: unknown; c?: unknown; n?: unknown; p?: unknown };
    if (data.v !== 1) return undefined;
    const values: Record<string, ScadValue> = {};
    if (data.p && typeof data.p === "object") {
      for (const [k, v] of Object.entries(data.p as Record<string, unknown>)) {
        if (typeof v === "number" || typeof v === "string" || typeof v === "boolean" || (Array.isArray(v) && v.every((x) => typeof x === "number"))) values[k] = v as ScadValue;
      }
    }
    const template = typeof data.t === "string" ? data.t : undefined;
    const code = typeof data.c === "string" ? data.c : undefined;
    if (!template && !code) return undefined;
    return { ...(template ? { template } : {}), ...(code ? { code } : {}), ...(typeof data.n === "string" ? { name: data.n.slice(0, 120) } : {}), values };
  } catch {
    return undefined;
  }
}

/** The link for this page: same address (so it also works in a sub-folder), part after "#". */
export function shareUrl(location: { origin: string; pathname: string; search?: string }, part: SharedPart, base?: string): string {
  // A home server is not reachable from outside: its links open on the public Partailor Online instead.
  if (base) return `${base.replace(/\/?$/, "/")}${PREFIX}${encodeShare(part)}`;
  return `${location.origin}${location.pathname}${location.search ?? ""}${PREFIX}${encodeShare(part)}`;
}

/** The shared part in a page's hash, if it holds one. */
export function readShareHash(hash: string): SharedPart | undefined {
  return hash.startsWith(PREFIX) ? decodeShare(hash.slice(PREFIX.length)) : undefined;
}

function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
