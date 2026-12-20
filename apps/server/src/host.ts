/**
 * Protection against DNS rebinding while no password is set. A web page on some other domain can make its own
 * name point at the Partailor machine; the browser then treats Partailor as part of that page and lets it call
 * the API. The Host header still carries the foreign name, so without a password Partailor only answers to
 * names that cannot belong to such a page: IP addresses, single-label names, local suffixes, and the names in
 * PARTAILOR_ALLOWED_HOSTS. With a password the session cookie protects the API, so every name works.
 */

/** Suffixes that only exist inside a home network. */
const LOCAL_SUFFIXES = [".local", ".lan", ".home", ".home.arpa", ".internal", ".localdomain", ".localhost", ".intranet", ".fritz.box"];

/** Extra names from PARTAILOR_ALLOWED_HOSTS: comma-separated; ".example.com" also allows every name below it. */
export function allowedHostsFromEnv(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.PARTAILOR_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase().replace(/\.$/, ""))
    .filter(Boolean);
}

/** The host name of a Host header, without port; IPv6 literals keep their brackets. */
export function hostName(header: string): string {
  const h = header.trim().toLowerCase();
  if (h.startsWith("[")) return h.slice(0, h.indexOf("]") + 1);
  return h.replace(/:\d*$/, "").replace(/\.$/, "");
}

export function isAllowedHost(header: string | undefined, extra: string[] = allowedHostsFromEnv()): boolean {
  // No Host header: not a browser, so not a rebinding page.
  if (!header) return true;
  const name = hostName(header);
  if (name.startsWith("[")) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(name)) return true;
  if (!name.includes(".")) return true;
  if (LOCAL_SUFFIXES.some((s) => name.endsWith(s))) return true;
  return extra.some((e) => (e.startsWith(".") ? name.endsWith(e) : name === e));
}

/** Shown instead of the app when the name is refused. */
export const HOST_REFUSED_PAGE = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Partailor</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:40em;margin:3em auto;padding:0 1em;color:#222}code{background:#f2f2f2;padding:0 .3em}</style></head>
<body>
<h1>Partailor</h1>
<p>Partailor without a password only answers to IP addresses and local names, to keep web pages on other domains
away from it. Open it by its IP address, set a password (⚙︎) there, or add this name to
<code>PARTAILOR_ALLOWED_HOSTS</code> in the container settings.</p>
<p lang="de">Ohne Passwort antwortet Partailor nur auf IP-Adressen und lokale Namen, damit Webseiten anderer Domains nicht
darauf zugreifen können. Öffne es über seine IP-Adresse und setze dort ein Passwort (⚙︎), oder trag diesen Namen
in <code>PARTAILOR_ALLOWED_HOSTS</code> in den Container-Einstellungen ein.</p>
</body></html>
`;
