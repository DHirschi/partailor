import i18n from "i18next";

/** A number with fixed decimals in the current language (0,25 in German), without thousands separators. */
export function fixed(n: number, digits: number, lang = i18n.language): string {
  return n.toLocaleString(lang || "en", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
}

/** A number as it is, with the decimal sign of the current language (82,5 in German). */
export function plain(n: number, lang = i18n.language): string {
  return lang?.startsWith("de") ? String(n).replace(".", ",") : String(n);
}

/** A screw size as people write it: M2,5 in German. Any other text stays as it is. */
export function screwSize(name: string, lang = i18n.language): string {
  return /^M\d\.\d$/.test(name) && lang?.startsWith("de") ? name.replace(".", ",") : name;
}

/** A clearance with its sign: +0,25 / -0,10 / 0,00. */
export function signedMm(n: number, lang = i18n.language): string {
  return `${n > 0 ? "+" : ""}${fixed(n, 2, lang)}`;
}
