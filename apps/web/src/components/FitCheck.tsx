import { checkHole, defaultFit, featureGroup, featureName, fitHoles, holeGroups, SCREW_HOLES, STOCK, stockLabel, suggestItems, type Fit, type FitProfile, type HoleGroup, type HoleItem, type RoundHole, type StlFeature } from "@partailor/core";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { fixed } from "../num";
import { Icon } from "./Icon";
import { RateField } from "./RateField";

interface Props {
  /** All round holes of the model. */
  holes: RoundHole[];
  features: StlFeature[];
  profile: FitProfile;
  onFit: (f: Omit<StlFeature, "n" | "sizes">) => void;
  onRemove: (f: StlFeature) => void;
  /** Marks these holes in the 3D view. */
  onMark: (holes: RoundHole[] | undefined) => void;
}

/** What was chosen for a group of holes; without one, the suggestion counts. */
interface Choice {
  item: string;
  /** Diameter of a round object that is not in the list (mm). */
  own?: number;
  fit?: Fit;
}

const keyOf = (i: HoleItem) => (i.kind === "hole" ? `hole:${i.d}` : i.kind === "screw" ? `screw:${i.size}:${i.type}` : `${i.kind}:${i.size}`);
function itemOf({ item, own }: Choice): HoleItem | undefined {
  const [kind, size, type] = item.split(":");
  if (kind === "own") return own === undefined ? undefined : { kind: "hole", d: own };
  if (kind === "hole") return { kind, d: Number(size) };
  if (kind === "screw") return { kind, size: size!, type: type as "through" | "insert" };
  return kind === "magnet" || kind === "bearing" ? { kind, size: size! } : undefined;
}
const SCREWS: Extract<HoleItem, { kind: "screw" }>[] = (["through", "insert"] as const).flatMap((type) => Object.entries(SCREW_HOLES).flatMap(([size, h]) => (h[type] === undefined ? [] : [{ kind: "screw" as const, size, type }])));

/** "7 holes found: check the fit": lists an imported model's holes, says what fits on this printer, and changes the others. */
export function FitCheck({ holes, features, profile, onFit, onRemove, onMark }: Props) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<Record<string, Choice>>({});
  const [marked, setMarked] = useState<string>();
  const groups = useMemo(() => holeGroups(holes, features), [holes, features]);
  const changed = features.filter((f) => f.holes);
  const shown = open ? groups.find((g) => g.id === marked) : undefined;
  useEffect(() => {
    onMark(shown?.holes);
    return () => onMark(undefined);
    // Only when other holes are to be marked: the callback is a new one each time.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  const label = (i: HoleItem): string => {
    if (i.kind === "hole") return t("fitCheck.round", { d: fixed(i.d, i.d % 1 ? 1 : 0) });
    if (i.kind === "screw") return t(i.type === "insert" ? "fitCheck.insert" : i.size.startsWith("wood") ? "fitCheck.wood" : "fitCheck.screw", { size: i.size.replace("wood", "").replace(".", t("print.decimal")) });
    return t(`fitCheck.${i.kind}`, { size: stockLabel(STOCK.find((p) => p.name === i.size)!).replace(/\./g, t("print.decimal")) });
  };
  const options = (items: HoleItem[]) => items.map((i) => <option key={keyOf(i)} value={keyOf(i)}>{label(i)}</option>);

  const row = (g: HoleGroup) => {
    const likely = suggestItems(g);
    const choice: Choice = choices[g.id] ?? { item: likely[0] ? keyOf(likely[0]) : "" };
    const item = itemOf(choice);
    const fit = item && (choice.fit ?? defaultFit(item));
    const check = item && fit && checkHole(g, item, fit, profile);
    const change = (next: Partial<Choice>) => {
      setChoices({ ...choices, [g.id]: { ...choice, ...next } });
      setMarked(g.id);
    };
    const known = new Set(likely.map(keyOf));
    const rest = (items: HoleItem[]) => options(items.filter((i) => !known.has(keyOf(i))));
    const size = `Ø ${fixed(g.diameter, 1)} mm`;
    return (
      <li key={g.id} data-testid="fit-check-row">
        <div className="fit-check-hole">
          <button className={marked === g.id ? "active" : ""} aria-pressed={marked === g.id} onClick={() => setMarked(marked === g.id ? undefined : g.id)} title={t("fitCheck.show")}>
            {size}{g.holes.length > 1 && ` ×${g.holes.length}`}
          </button>
          <span className="muted small">{g.through ? t("fitCheck.through") : t("fitCheck.deep", { depth: fixed(g.depth, 1) })}</span>
        </div>
        <div className="fit-check-choice">
          <select value={choice.item} onChange={(e) => change({ item: e.target.value, fit: undefined } as Partial<Choice>)} aria-label={t("fitCheck.what", { size })}>
            <option value="">{t("fitCheck.nothing")}</option>
            {likely.length > 0 && <optgroup label={t("fitCheck.likely")}>{options(likely)}</optgroup>}
            <optgroup label={t("fitCheck.other")}>
              <option value="own">{t("fitCheck.own")}</option>
            </optgroup>
            <optgroup label={t("fitCheck.screws")}>{rest(SCREWS.filter((s) => s.type === "through"))}</optgroup>
            <optgroup label={t("fitCheck.inserts")}>{rest(SCREWS.filter((s) => s.type === "insert"))}</optgroup>
            {(["magnet", "bearing"] as const).map((kind) => (
              <optgroup key={kind} label={t(`fitCheck.${kind}s`)}>{rest(STOCK.filter((p) => p.kind === kind).map((p) => ({ kind, size: p.name })))}</optgroup>
            ))}
          </select>
          {choice.item === "own" && (
            <label className="fit-check-own">
              <RateField value={choice.own} min={0.5} max={300} placeholder={fixed(g.diameter, 1)} onChange={(own) => change({ own } as Partial<Choice>)} testId="fit-check-own" /> mm
            </label>
          )}
          {item && item.kind !== "screw" && (
            <select value={fit} onChange={(e) => change({ fit: e.target.value as Fit })} aria-label={t("fitCheck.how", { size })}>
              {(item.kind === "hole" ? (["loose", "slide", "press"] as const) : (["press", "slide"] as const)).map((f) => <option key={f} value={f}>{t(`fit.${f}`)}</option>)}
            </select>
          )}
        </div>
        {check && (
          <div className="fit-check-result" role="status">
            <span className={`badge ${check.verdict === "fits" ? "badge-ok" : "badge-warn"}`} data-testid="fit-check-verdict">{t(`fitCheck.verdict.${check.verdict}`)}</span>
            <span className="small">
              {check.verdict === "blind"
                ? t("fitCheck.blind", { has: fixed(g.depth, 1) })
                : check.verdict === "shallow"
                ? t("fitCheck.shallow", { has: fixed(g.depth, 1), needs: fixed(check.minDepth!, 1) })
                : t(check.verdict === "fits" ? "fitCheck.has" : "fitCheck.needs", { has: fixed(check.has, 2), needs: fixed(check.needs, 2) })}
            </span>
            {check.verdict !== "fits" && (check.fixable ? (
              <button className="primary" onClick={() => onFit(fitHoles(g, item, fit))} data-testid="fit-check-fix">{t("fitCheck.fix")}</button>
            ) : (
              <span className="muted small">{t(check.verdict === "loose" ? "viewer.holeWider" : "fitCheck.notDeeper")}</span>
            ))}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="fit-check" data-testid="fit-check">
      <button className="fit-check-open" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="fit-check-open">
        <span>{t("fitCheck.found", { count: holes.length })}</span>
        <strong>{t("fitCheck.open")} <Icon name="chevronDown" size={14} /></strong>
      </button>
      {open && (
        <>
          <p className="muted small">{t("fitCheck.hint")}</p>
          {!profile.calibratedAt.external && <p className="muted small">{t("fitCheck.start")}</p>}
          <ul>{groups.map(row)}</ul>
          {changed.length > 0 && (
            <ul className="fit-check-changed" aria-label={t("fitCheck.changed")}>
              {changed.map((f) => (
                <li key={featureName(f)}>
                  <Icon name="check" size={14} /> {t("fitCheck.changedTo", { name: featureGroup(f, i18n.language), d: fixed(f.holes![0]!.d, 1) })}{f.holes!.length > 1 && ` ×${f.holes!.length}`}
                  <button className="link" onClick={() => onRemove(f)} aria-label={t("viewer.featureRemove", { name: featureGroup(f, i18n.language) })}>{t("fitCheck.undo")}</button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
