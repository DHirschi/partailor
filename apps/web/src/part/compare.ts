/** What sets two saved versions of a part apart, for the comparison in My parts. */
import { clearanceChanges, nozzleOf, parseCustomizer, parsePrintSettings, parseTranslations, type ClearanceChange, type FitProfile, type PrintSettings } from "@partailor/core";
import { humanize, showValue, type Change, type VersionData } from "./changes";
import { usesLibrary } from "./profile";

export interface SavedVersion extends VersionData {
  profile: FitProfile;
}

export interface PrintChange {
  key: keyof PrintSettings;
  from: PrintSettings[keyof PrintSettings];
  to: PrintSettings[keyof PrintSettings];
}

export interface Comparison {
  /** Parameter values; "–" where a version does not have the parameter. */
  params: Change[];
  print: PrintChange[];
  clearances: ClearanceChange[];
  /** The code differs in more than its print settings. */
  codeChanged: boolean;
}

const NONE = "–";

export function compareVersions(a: SavedVersion, b: SavedVersion, lang: string): Comparison {
  const read = (v: SavedVersion) => {
    const tr = parseTranslations(v.code, lang);
    return new Map(
      parseCustomizer(v.code).map((p) => {
        const value = v.values[p.name] ?? p.default;
        return [p.name, { label: tr[p.name] ?? humanize(p.name), raw: JSON.stringify(value), text: showValue(p, value, tr, lang) }];
      }),
    );
  };
  const [left, right] = [read(a), read(b)];
  const params = [...new Set([...right.keys(), ...left.keys()])].flatMap((name) => {
    const [x, y] = [left.get(name), right.get(name)];
    return x?.raw === y?.raw ? [] : [{ label: (y ?? x)!.label, from: x?.text ?? NONE, to: y?.text ?? NONE }];
  });

  const [pa, pb] = [a, b].map((v) => parsePrintSettings(v.code, nozzleOf(v.profile)).settings) as [PrintSettings, PrintSettings];
  const print = (Object.keys(pb) as (keyof PrintSettings)[]).filter((k) => pa[k] !== pb[k]).map((key) => ({ key, from: pa[key], to: pb[key] }));

  return {
    params,
    print,
    clearances: usesLibrary(a.code) || usesLibrary(b.code) ? clearances(a.profile, b.profile) : [],
    codeChanged: plain(a.code) !== plain(b.code),
  };
}

/** Threads and screw holes only count once calibrated, so they are looked up from both sides. */
function clearances(a: FitProfile, b: FitProfile): ClearanceChange[] {
  const there = clearanceChanges(a, b);
  const back = clearanceChanges(b, a).filter((c) => !there.some((d) => d.what === c.what));
  return [...there, ...back.map((c) => ({ what: c.what, from: c.to, to: c.from }))].filter((c) => Math.abs(c.from - c.to) > 1e-6);
}

const plain = (code: string) => code.replace(/^[ \t]*\/\/[ \t]*@print\b.*$/m, "").replace(/\s+/g, " ").trim();
