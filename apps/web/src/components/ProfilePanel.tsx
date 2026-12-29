import { useCustomPrinters } from "../printers";
import { DEFAULT_NOZZLE, NOZZLES, nozzleOf, type Nozzle, HOLE_TYPES, atlasEntryFromProfile, atlasIsWide, type Drift, type Mate, type StartInfo, atlasIssueUrl, calibrationState, encodeFitCode, FITS, type ProfileChange, MATERIALS, MAX_PRINTER_NAME, PRINTER_GROUPS, PRINTERS, type Fit, type FitChange, type FitProfile, type Material, materialName, type OwnMaterial, type ProbeRating, sameMaterialName, threadFits } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SOURCE_URL } from "../mode";
import { useClearanceLabel, useHoleLabel } from "./holeLabel";
import { useFitSize } from "./fitLabel";
import { Icon } from "./Icon";
import { OtherTools } from "./OtherTools";
import { HeldNote, Holds, type HeldRating } from "./HoldCard";
import { RatingText } from "./RatingText";
import { HelpLink } from "../help/HelpLink";
import { fixed, signedMm } from "../num";

interface Props {
  profile: FitProfile;
  material: Material;
  onMaterial: (m: Material, own?: string) => void;
  ownMaterials: readonly OwnMaterial[];
  /** Opens the own materials in the settings; absent while calibrating. */
  onOwnMaterial?: () => void;
  /** Absent while calibrating: the printer stays fixed then. */
  onPrinter?: (name: string) => void;
  /** Absent while calibrating, like the printer. */
  onNozzle?: (n: Nozzle) => void;
  /** Printers with saved profiles, including typed-in names. */
  savedPrinters?: string[];
  /** Absent while calibrating. */
  onCalibrate?: () => void;
  /** Rated prints made with this profile (what it learns from); absent while unknown. */
  rated?: number;
  /** Rated prints per mate and fit, shown next to each clearance. */
  counts?: Record<Mate, Record<Fit, number>>;
  /** Rated test pieces made with this profile, oldest first. */
  probes?: readonly ProbeRating[];
  /** Whether press fits lasted, oldest first. */
  holds?: readonly HeldRating[];
  onRemoveProbe?: (id: string) => void;
  /** A part from another program was rated; absent while ratings cannot be saved. */
  onRatedOther?: () => void;
  onError?: (e: Error) => void;
  /** Takes back the last change; offered while the profile knows what was before. */
  onUndo?: () => void;
  /** Forgets everything learned; absent while nothing is saved. */
  onReset?: () => void;
  /** Where the values of an unsaved profile come from. */
  start?: StartInfo;
  /** Clearance changes suggested by print feedback; `drift` when a fit that fitted went one way several times. */
  suggestion?: { changes: FitChange[]; drift?: Drift[]; onApply: () => void; onDismiss: () => void };
}

/** Values of the material picker besides the built-in materials. */
const OWN = "own:";
const ADD_OWN = "+own";

export function ProfilePanel({ profile, material, onMaterial, ownMaterials, onOwnMaterial, onPrinter, onNozzle, savedPrinters = [], rated, counts, start, onUndo, onReset, onCalibrate, suggestion, probes = [], holds = [], onRemoveProbe, onRatedOther, onError }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const mm = signedMm;
  const holeLabel = useHoleLabel();
  const state = calibrationState(profile);
  const badge = { none: "badge-warn", partial: "badge-info", full: "badge-ok" }[state];

  // A part may bring a material that is no longer in the list.
  const listed = profile.ownMaterial === undefined || ownMaterials.some((m) => sameMaterialName(m.name, profile.ownMaterial));
  const shownOwn: Pick<OwnMaterial, "name" | "base">[] = listed ? [...ownMaterials] : [...ownMaterials, { name: profile.ownMaterial!, base: material }];

  return (
    <section className="profile" data-testid="profile">
      <div className="panel-head">
        <h2 className="help-heading">{t("profile.title")} <HelpLink id="calibrate" about={t("profile.title")} /></h2>
        <span
          className={`badge ${badge}`}
          data-testid="profile-status"
          title={state === "full" ? undefined : t(`profile.hint.${state}`)}
        >
          {t(`profile.state.${state}`)}
        </span>
      </div>
      <div className="profile-selects">
        {onPrinter ? (
          <PrinterPicker printer={profile.printer} saved={savedPrinters} onPrinter={onPrinter} />
        ) : (
          <p className="printer-name">{profile.printer}{profile.nozzle ? ` · ${fixed(profile.nozzle, 1)} mm` : ""}</p>
        )}
        <div className="field">
          <label htmlFor="material">{t("profile.material")}</label>
          <select
            id="material"
            value={profile.ownMaterial === undefined ? material : `${OWN}${profile.ownMaterial}`}
            onChange={(e) => {
              const v = e.target.value;
              if (v === ADD_OWN) return onOwnMaterial?.();
              if (!v.startsWith(OWN)) return onMaterial(v as Material);
              const own = shownOwn.find((m) => m.name === v.slice(OWN.length));
              if (own) onMaterial(own.base, own.name);
            }}
          >
            {MATERIALS.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
            {shownOwn.length > 0 && (
              <optgroup label={t("materials.own")}>
                {shownOwn.map((m) => <option key={m.name} value={`${OWN}${m.name}`}>{m.name}</option>)}
              </optgroup>
            )}
            {onOwnMaterial && <option value={ADD_OWN}>{t("materials.addOption")}</option>}
          </select>
        </div>
        {onNozzle && (
          <div className="field">
            <div className="field-label">
              <label htmlFor="nozzle">{t("profile.nozzle")}</label>
              <HelpLink id="printer-material" about={t("profile.nozzle")} />
            </div>
            <select id="nozzle" value={nozzleOf(profile)} onChange={(e) => onNozzle(Number(e.target.value) as Nozzle)} data-testid="nozzle">
              {NOZZLES.map((n) => <option key={n} value={n}>{fixed(n, 1)} mm</option>)}
            </select>
          </div>
        )}
      </div>
      {profile.ownMaterial !== undefined && <p className="small muted" data-testid="material-hint">{t("materials.behavesLike", { material: profile.material })}</p>}
      {nozzleOf(profile) !== DEFAULT_NOZZLE && <p className="small muted" data-testid="nozzle-hint">{t("profile.nozzleHint", { mm: fixed(nozzleOf(profile), 1) })}</p>}
      <Learned rated={rated} improved={(profile.history ?? []).filter((h) => h.source === "feedback").length} />
      <Start profile={profile} start={start} />
      <div className="profile-actions">
        <button className="link" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <Icon name="chevronDown" size={14} className={open ? "fold-arrow" : "fold-arrow folded"} /> {t("profile.details")}
        </button>
        {onCalibrate && <button onClick={onCalibrate} data-testid="calibrate">{t("profile.calibrate")}</button>}
      </div>
      {onPrinter && <OtherTools profile={profile} onRated={onRatedOther} onError={onError} />}
      {open && (
        <table className="profile-table" data-testid="profile-table">
          <thead>
            <tr>
              <th />
              {FITS.map((f) => <th key={f}>{t(`fit.${f}`)}</th>)}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th title={t("profile.printedHint")}>{t("profile.printed")}{profile.calibratedAt.printed ? " ✓" : ""}</th>
              {FITS.map((f) => (
                <td key={f}>
                  {mm(profile.printed[f])}
                  <FitSource profile={profile} table="printed" rated={counts?.printed[f]} start={start} />
                  <HeldNote short holds={holds} mate="printed" fit={f} clearance={profile.printed[f]} />
                </td>
              ))}
            </tr>
            <tr>
              <th title={t("profile.externalHint")}>{t("profile.external")}{profile.calibratedAt.external ? " ✓" : ""}</th>
              {FITS.map((f) => (
                <td key={f}>
                  {mm(profile.external[f])}
                  <FitSource profile={profile} table="external" rated={counts?.external[f]} start={start} />
                  <HeldNote short holds={holds} mate="external" fit={f} clearance={profile.external[f]} />
                </td>
              ))}
            </tr>
            <tr className={profile.thread ? "" : "muted"}>
              <th title={t("profile.threadHint")}>{t("profile.thread")}{profile.calibratedAt.thread ? " ✓" : ""}</th>
              {FITS.map((f) => (
                <td key={f}>
                  {mm(threadFits(profile)[f])}
                  {counts?.thread[f] ? <small className="fit-source muted">{t("profile.prints", { count: counts.thread[f] })}</small> : null}
                </td>
              ))}
            </tr>
            <tr>
              <th>{t("profile.holeComp")}</th>
              <td colSpan={3}>{mm(profile.holeComp)}</td>
            </tr>
            {HOLE_TYPES.flatMap((type) =>
              Object.entries(profile.holes?.[type] ?? {}).map(([size, v]) => (
                <tr key={`${type}.${size}`} data-testid={`profile-hole-${type}-${size}`}>
                  <th>{holeLabel(type, size)} ✓</th>
                  <td colSpan={3}>{mm(v)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      )}
      {open && <p className="muted">{t("profile.unit")}</p>}
      {open && (
        <p className="small slicer-value" data-testid="profile-slicer">
          {t("profile.slicer", { mm: fixed(slicerHoleCompensation(profile), 2) })}
          {!profile.calibratedAt.external && <> {t("profile.slicerStart")}</>}{" "}
          <span className="muted">{t("profile.slicerHint")}</span>
        </p>
      )}
      {open && <FitCode profile={profile} calibrated={state !== "none"} />}
      {open && profile.history && profile.history.length > 0 && <History history={profile.history} />}
      {open && onRemoveProbe && probes.length > 0 && <Probes probes={probes} onRemove={onRemoveProbe} />}
      {open && onRemoveProbe && holds.length > 0 && <Holds holds={holds} onRemove={onRemoveProbe} />}
      {open && ((onUndo && profile.before) || onReset) && (
        <div className="profile-back">
          {onUndo && profile.before && <button className="link" onClick={onUndo} data-testid="profile-undo">{t("profile.undo")}</button>}
          {onReset && <button className="link" onClick={onReset} data-testid="profile-reset">{t("profile.reset")}</button>}
        </div>
      )}
      {suggestion && (
        <div className="suggestion" data-testid="profile-suggestion">
          <strong>{t(suggestion.drift?.length ? "suggest.driftTitle" : "suggest.title")}</strong>
          {suggestion.drift?.map((d) => (
            <p key={`${d.mate}-${d.fit}`} className="small" data-testid="profile-drift">
              {t("suggest.drift", { fit: t(`fit.${d.fit}`), mate: t(`feedback.mateShort.${d.mate}`), rating: t(`suggest.driftRating.${d.rating}`), count: d.count })}
            </p>
          ))}
          <ul>
            {suggestion.changes.map((c) => (
              <li key={`${c.mate}-${c.fit}`}>
                {t(`fit.${c.fit}`)} · {t(`feedback.mateShort.${c.mate}`)}: {fixed(c.from, 2)} → <strong>{fixed(c.to, 2)}</strong> mm
                <span className="muted">
                  {" "}
                  ({c.followsFrom
                    ? t("suggest.follows", { fit: t(`fit.${c.followsFrom}`) })
                    : [
                        c.tight && t("suggest.tight", { count: c.tight }),
                        c.looser && t("suggest.looser", { count: c.looser }),
                        c.loose && t("suggest.loose", { count: c.loose }),
                        c.fits && t("suggest.fits", { count: c.fits }),
                      ].filter(Boolean).join(", ")})
                </span>
              </li>
            ))}
          </ul>
          <div className="profile-actions">
            <button className="link" onClick={suggestion.onDismiss}>{t("suggest.dismiss")}</button>
            {suggestion.drift?.length && onCalibrate ? <button onClick={onCalibrate}>{t("suggest.recalibrate")}</button> : null}
            <button className="primary" onClick={suggestion.onApply}>{t("suggest.apply")}</button>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * The value for "X-Y hole compensation" in Bambu Studio and OrcaSlicer, for models from elsewhere: the slicer grows
 * each hole wall by it (a radius), the profile's hole compensation is on the diameter.
 */
export function slicerHoleCompensation(p: FitProfile): number {
  return Math.round((p.holeComp / 2) * 100) / 100;
}

const OTHER = "__other";

/** Known printers by maker, printers with saved profiles, and "other…" to type a name. */
function PrinterPicker({ printer, saved, onPrinter }: { printer: string; saved: string[]; onPrinter: (name: string) => void }) {
  const { t } = useTranslation();
  const [typing, setTyping] = useState(false);
  const [name, setName] = useState("");
  const custom = useCustomPrinters();
  const own = [...new Set([...saved, printer, ...custom.map((p) => p.name)])].filter((p) => !PRINTERS.includes(p)).sort();
  const done = () => {
    if (name.trim()) onPrinter(name);
    setTyping(false);
    setName("");
  };
  return (
    <div className="field">
      <label htmlFor="printer">{t("profile.printer")}</label>
      {typing ? (
        <div className="printer-other">
          <input
            id="printer"
            type="text"
            autoFocus
            maxLength={MAX_PRINTER_NAME}
            placeholder={t("profile.printerPlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && done()}
            data-testid="printer-name"
          />
          <button onClick={done}>{t("profile.printerOk")}</button>
        </div>
      ) : (
        <select id="printer" value={printer} onChange={(e) => (e.target.value === OTHER ? setTyping(true) : onPrinter(e.target.value))} data-testid="printer">
          {PRINTER_GROUPS.map((g) => (
            <optgroup key={g.brand} label={g.brand}>
              {g.models.map((m) => (
                <option key={m} value={`${g.brand} ${m}`}>{`${g.brand} ${m}`}</option>
              ))}
            </optgroup>
          ))}
          {own.length > 0 && (
            <optgroup label={t("profile.printerOwn")}>
              {own.map((p) => <option key={p} value={p}>{p}</option>)}
            </optgroup>
          )}
          <option value={OTHER}>{t("profile.printerOther")}</option>
        </select>
      )}
    </div>
  );
}

/**
 * Where the values come from: a link to share calibrated ones in the tolerance atlas, or for an unsaved profile the
 * material it was estimated from, or the atlas medians with their spread.
 */
/** The profile as a fit code to paste into Partailor-made models on MakerWorld or in OpenSCAD. */
function FitCode({ profile, calibrated }: { profile: FitProfile; calibrated: boolean }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  if (!calibrated) return <p className="small muted" data-testid="fit-code-later">{t("fitCode.later")}</p>;
  const code = encodeFitCode(profile);
  const copy = () => {
    void navigator.clipboard?.writeText(code).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () => undefined,
    );
  };
  return (
    <div className="fit-code" data-testid="fit-code">
      <label htmlFor="fit-code">{t("fitCode.label")}</label>
      <div className="fit-code-row">
        <input id="fit-code" readOnly value={code} onFocus={(e) => e.currentTarget.select()} spellCheck={false} />
        <button onClick={copy} data-testid="fit-code-copy">{copied ? t("fitCode.copied") : t("fitCode.copy")}</button>
      </div>
      <p className="small muted">{t("fitCode.hint")}</p>
    </div>
  );
}

function Start({ profile, start }: { profile: FitProfile; start?: StartInfo }) {
  const { t } = useTranslation();
  const shared = atlasEntryFromProfile(profile);
  if (shared) {
    return (
      <p className="atlas small" data-testid="profile-atlas">
        <a href={atlasIssueUrl(SOURCE_URL, shared)} target="_blank" rel="noreferrer" title={t("profile.atlasShareHint")}>
          {t("profile.atlasShare")}
        </a>
        <span className="muted"> · {t("profile.atlasPublic")}</span>
      </p>
    );
  }
  if (start?.kind === "own" && start.from) {
    return <p className="atlas small muted" data-testid="profile-start">{start.fromNozzle ? t("profile.startNozzle", { from: fixed(start.fromNozzle, 1) }) : t("profile.startOwn", { from: start.from, material: materialName(profile) })}</p>;
  }
  if (start?.kind === "atlas" && start.atlas) {
    const a = start.atlas;
    const range = a.range?.printed ?? a.range?.external;
    const wide = atlasIsWide(a);
    return (
      <p className={`atlas small ${wide ? "" : "muted"}`} data-testid="profile-atlas">
        {t("profile.atlasStart", { count: a.count })}
        {range && <> {t("profile.atlasRange", { min: fixed(range.min, 2), max: fixed(range.max, 2) })}</>}{" "}
        {wide ? <strong>{t("profile.atlasWide")}</strong> : t("profile.atlasOnlyStart")}
      </p>
    );
  }
  return null;
}

/** Under a clearance: where an uncalibrated value comes from, and how many prints were rated with that fit. */
function FitSource({ profile, table, rated, start }: { profile: FitProfile; table: "printed" | "external"; rated?: number; start?: StartInfo }) {
  const { t } = useTranslation();
  // A calibrated row already has its ✓; only uncalibrated values say where they come from.
  const source = profile.calibratedAt[table]
    ? undefined
    : start?.kind === "own"
      ? t("profile.src.own", { from: start.fromNozzle ? `${fixed(start.fromNozzle, 1)} mm` : start.from })
      : start?.kind === "atlas" && start.atlas?.[table]
        ? t("profile.src.atlas")
        : start
          ? t("profile.src.default")
          : undefined;
  const parts = [source, rated ? t("profile.prints", { count: rated }) : undefined].filter(Boolean);
  return parts.length ? <small className="fit-source muted">{parts.join(" · ")}</small> : null;
}

/** What the profile has learned so far, or how it would learn. */
function Learned({ rated, improved }: { rated: number | undefined; improved: number }) {
  const { t } = useTranslation();
  if (rated === undefined) return null;
  if (rated === 0 && improved === 0) return <p className="learned muted" data-testid="profile-learned">{t("profile.learnHint")}</p>;
  return (
    <p className="learned" data-testid="profile-learned">
      {t("profile.learned", { count: rated })}
      {improved > 0 && <> · {t("profile.improved", { count: improved })}</>}
    </p>
  );
}

/** Rated test pieces, newest first; a wrong rating can be taken out. */
function Probes({ probes, onRemove }: { probes: readonly ProbeRating[]; onRemove: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const size = useFitSize();
  return (
    <div className="profile-history" data-testid="profile-probes">
      <strong className="small">{t("profile.probes", { count: probes.length })}</strong>
      <ul className="feedback profile-probes">
        {[...probes].reverse().map((p) => (
          <li key={p.id} className={`rating rating-${p.rating}`}>
            <span>
              <span className="muted">{new Date(p.createdAt).toLocaleDateString(i18n.language)}</span> {p.part === undefined ? size(p) : p.part || t("otherTools.unnamed")} · {fixed(p.clearance, 2)} mm: <RatingText f={p} />
            </span>
            <button className="link" aria-label={t("library.removeFeedback")} onClick={() => onRemove(p.id)}><Icon name="x" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Calibrations and applied suggestions, newest first. */
function History({ history }: { history: ProfileChange[] }) {
  const { t, i18n } = useTranslation();
  const label = useClearanceLabel();
  return (
    <div className="profile-history" data-testid="profile-history">
      <strong className="small">{t("profile.history")}</strong>
      <ul>
        {[...history].reverse().slice(0, 10).map((h, i) => (
          <li key={i} className="small">
            <span className="muted">{new Date(h.at).toLocaleDateString(i18n.language)}</span> {t(`profile.source.${h.source}`)}
            {h.changes.length === 0 ? (
              <span className="muted"> – {t("profile.noChange")}</span>
            ) : (
              <ul>
                {h.changes.map((c) => (
                  <li key={c.what}>
                    {label(c.what)}: {fixed(c.from, 2)} → <strong>{fixed(c.to, 2)}</strong> mm
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
