import i18n from "i18next";

/** A number with fixed decimals in the current language (0,25 in German), without thousands separators. */
export function fixed(n: number, digits: number, lang = i18n.language): string {
  return n.toLocaleString(lang || "en", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false });
}

/** A clearance with its sign: +0,25 / -0,10 / 0,00. */
export function signedMm(n: number, lang = i18n.language): string {
  return `${n > 0 ? "+" : ""}${fixed(n, 2, lang)}`;
}
