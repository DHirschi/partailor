/** What OpenSCAD reports, in words for people. The patterns are the messages of the OpenSCAD build in use; anything else stays as it is. */
import type { TFunction } from "i18next";
import { fixed } from "../num";

const NAMED: [RegExp, string][] = [
  [/^Parser error: syntax error$/, "syntax"],
  [/^Parser error: Unterminated string$/, "string"],
  [/^Ignoring unknown variable ["'](.+)["']$/, "variable"],
  [/^Ignoring unknown module '(.+)'$/, "module"],
  [/^Ignoring unknown function '(.+)'$/, "function"],
  [/^Can't open (?:include file|library|import file) '(?:[^']*\/)?([^'/]+)'/, "missing"],
  [/^Assertion '(.+)' failed$/, "assert"],
  [/^Recursion detected calling (?:function|module) '(.+)'$/, "recursion"],
  [/^Unable to convert (\w+)\(.*\) parameter to a /, "convert"],
  [/^Problem converting (\w+)\(.*\) parameter$/, "convert"],
  [/^undefined operation \((.+)\)$/, "operation"],
  [/^Mixing 2D and 3D objects is not supported$/, "mixed"],
  [/^Ignoring [23]D child object for [23]D operation$/, "mixed"],
  [/^variable "(.+)" not specified as parameter$/, "parameter"],
  [/^Bad range parameter in for statement: too many elements/, "range"],
  [/^module (\w+)\(\) does not support child modules$/, "children"],
  [/^The model produced no 3D geometry\.$/, "empty"],
  [/^The model is only 2D\./, "flat"],
];

export function explain(text: string, t: TFunction): string {
  const m = /^(ERROR|WARNING|TRACE): (.*?)(?: in line (\d+)| in file (?:[^,]*\/)?([^,/]+), line (\d+))?$/s.exec(text);
  if (!m) return text;
  const [, kind, message = "", line, file, fileLine] = m;
  const place = line ? t("scadSays.line", { line }) : file ? t("scadSays.file", { file, line: fileLine }) : "";
  if (kind === "TRACE") {
    const name = /^called by '(.+)'$/.exec(message)?.[1];
    return name ? t("scadSays.trace", { name, place }) : text;
  }
  const what = words(message, t);
  return what === undefined ? text : t(kind === "ERROR" ? "scadSays.error" : "scadSays.warning", { place, what });
}

const mm = (n: string) => fixed(Number(n), 1);

function words(message: string, t: TFunction): string | undefined {
  // The author of the code explains the check: those words count.
  const own = /^Assertion '.*' failed: "(.+)"$/s.exec(message);
  if (own) return own[1];
  const twice = /^"(.+)" was assigned on line (\d+) but was overwritten$/.exec(message);
  if (twice) return t("scadSays.overwritten", { name: twice[1], line: twice[2] });
  const loose = /^A separate piece \((.+) mm\) floats ([\d.]+) mm above/.exec(message);
  if (loose) return t("scadSays.floating", { size: loose[1]!.replace(/[\d.]+/g, mm), above: mm(loose[2]!) });
  for (const [pattern, key] of NAMED) {
    const found = pattern.exec(message);
    if (found) return t(`scadSays.${key}`, { name: found[1] });
  }
  return undefined;
}
