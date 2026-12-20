/**
 * Translations of the Customizer texts, kept in the part code as a comment
 * block that OpenSCAD ignores:
 *
 *   // @i18n de
 *   //   rod_d => Stangen-Ø
 *   //   Rod diameter (mm) => Durchmesser der Stange (mm)
 *   //   Mounting => Befestigung
 *
 * A key is a parameter name (giving its label) or any shown text: a
 * description, a group name or a dropdown label. The block ends at the first
 * line that is not such a comment entry.
 */
export type Translations = Record<string, string>;

const HEADER = /^\/\/\s*@i18n\s+([A-Za-z-]+)\s*$/;
const ENTRY = /^\/\/\s*(.+?)\s*=>\s*(.+?)\s*$/;

export function parseTranslations(source: string, lang: string): Translations {
  const want = lang.toLowerCase().split("-")[0];
  const out: Translations = {};
  let active = false;
  for (const raw of source.split(/\r?\n/)) {
    const line = raw.trim();
    const header = HEADER.exec(line);
    if (header) {
      active = header[1]!.toLowerCase().split("-")[0] === want;
      continue;
    }
    if (!active) continue;
    const entry = ENTRY.exec(line);
    if (!entry) {
      active = false;
      continue;
    }
    out[entry[1]!] = entry[2]!;
  }
  return out;
}
