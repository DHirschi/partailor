import { storageKey } from "../mode";
import { readJson, writeJson } from "../storage";
import {
  applyCalibration,
  applyHoleTest,
  CALIBRATION_STEPS,
  cleanHoleRows,
  DEFAULT_HOLE_ROWS,
  DEFAULT_NOMINAL,
  evaluateCalibration,
  evaluateHoleTest,
  FITS,
  HOLE_OFFSETS,
  HOLE_ROW_CHOICES,
  holeRowKey,
  isHoleKind,
  MAX_HOLE_ROWS,
  RATINGS,
  type CalibrationKind,
  type CalibrationSetup,
  type FitProfile,
  type HoleKind,
  type HolePicks,
  type HoleRow,
  type Rating,
  threadFits,
} from "@partailor/core";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { ProfileUpdate } from "../profiles";
import { errorText } from "../errorText";
import { NumField } from "./NumField";
import { useHoleLabel } from "./holeLabel";
import { useTranslation } from "react-i18next";
import { toast } from "../toast";
import { Icon } from "./Icon";
import { signedMm } from "../num";
import { UNTESTED_CALIBRATIONS } from "../beta";
import { UntestedNote } from "./UntestedNote";

interface Props {
  setup: CalibrationSetup;
  onSetup: (s: CalibrationSetup) => void;
  profile: FitProfile;
  onSave: (update: ProfileUpdate) => Promise<void>;
  onClose: () => void;
  /** Export buttons for the rendered test piece. */
  exportSlot: ReactNode;
}

type Ratings = (Rating | undefined)[];

/** Saving a result: it counts as saved only once the library has it; after a failure the button can be used again. */
function useSave(onSave: Props["onSave"]) {
  const { t } = useTranslation();
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const save = async (update: ProfileUpdate) => {
    setSaving(true);
    setError(undefined);
    try {
      await onSave(update);
      setSaved(true);
      toast(t("toast.calibrated"));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };
  return { saved, setSaved, saving, error, save };
}

const draftKey = (profile: FitProfile, kind: CalibrationKind) => storageKey(`calibration.${profile.id}.${kind}`);

function loadDraft(profile: FitProfile, kind: CalibrationKind): Ratings {
  const raw = readJson<unknown>(draftKey(profile, kind), []);
  const at = (i: number) => (Array.isArray(raw) ? (raw[i] as unknown) : undefined);
  return CALIBRATION_STEPS[kind].map((_, i) => ((RATINGS as readonly unknown[]).includes(at(i)) ? (at(i) as Rating) : undefined));
}

const KINDS = ["printed", "external", "thread", "insert", "screw"] as const;

/** Tabs for the five tests; a new test starts with its default size or rows. */
function KindTabs({ setup, onSetup }: Pick<Props, "setup" | "onSetup">) {
  const { t } = useTranslation();
  return (
    <div className="segmented wrap" role="tablist">
      {KINDS.map((k) => (
        <button
          key={k}
          role="tab"
          aria-selected={setup.kind === k}
          className={setup.kind === k ? "active" : ""}
          data-testid={`calibration-kind-${k}`}
          onClick={() => {
            if (k === setup.kind) return;
            onSetup(isHoleKind(k) ? { kind: k, nominal: 0, rows: DEFAULT_HOLE_ROWS[k] } : { kind: k, nominal: DEFAULT_NOMINAL[k] });
          }}
        >
          {t(`calibration.kind.${k}`)}
        </button>
      ))}
    </div>
  );
}

/** The button that opened this view is gone: the keyboard and screen readers go on at its heading. */
const focusHeading = (el: HTMLElement | null) => {
  if (document.activeElement === document.body) el?.focus({ preventScroll: true });
};

export function CalibrationPanel(props: Props) {
  const { setup } = props;
  const panel = isHoleKind(setup.kind) ? <HolePanel {...props} kind={setup.kind} /> : <FitPanel {...props} kind={setup.kind} />;
  return UNTESTED_CALIBRATIONS.has(setup.kind) ? (
    <>
      <UntestedNote />
      {panel}
    </>
  ) : (
    panel
  );
}

function FitPanel({ setup, onSetup, profile, onSave, onClose, exportSlot, kind }: Props & { kind: CalibrationKind }) {
  const { t } = useTranslation();
  const steps = CALIBRATION_STEPS[kind];
  const [ratings, setRatings] = useState<Ratings>(() => loadDraft(profile, kind));
  const { saved, setSaved, saving, error, save } = useSave(onSave);

  // Each test and material keeps its own draft, so you can print now and rate later.
  useEffect(() => {
    setRatings(loadDraft(profile, kind));
    setSaved(false);
  }, [profile.id, kind]);

  useEffect(() => void writeJson(draftKey(profile, kind), ratings), [profile.id, kind, ratings]);

  const result = useMemo(() => evaluateCalibration(kind, ratings), [kind, ratings]);
  const rate = (i: number, r: Rating) => {
    setSaved(false);
    setRatings((prev) => prev.map((x, j) => (j === i ? r : x)));
  };
  const mm = signedMm;
  const current = kind === "thread" ? threadFits(profile) : profile[kind];

  return (
    <div className="calibration" data-testid="calibration">
      <div className="panel-head">
        <h2 tabIndex={-1} ref={focusHeading}>{t("calibration.title")}</h2>
        <button className="back" onClick={onClose} data-testid="calibration-back"><Icon name="arrowLeft" /> {t("calibration.close")}</button>
      </div>

      <KindTabs setup={setup} onSetup={onSetup} />

      <ol className="steps">
        <li>
          <strong>{t("calibration.step1")}</strong>
          <p className="muted">{t(`calibration.howto.${kind}`)}</p>
          {kind !== "thread" && (
            <div className="field">
              <label htmlFor="nominal">{t(`calibration.nominal.${kind}`)}</label>
              <NumField id="nominal" min={3} max={20} value={setup.nominal} onChange={(n) => onSetup({ ...setup, nominal: n })} />
            </div>
          )}
          <div className="export-inline">{exportSlot}</div>
        </li>
        <li>
          <strong>{t(kind === "thread" ? "calibration.step2Nuts" : "calibration.step2")}</strong>
          <p className="muted">{t(`calibration.rateHint.${kind}`)}</p>
          <table className="ratings">
            <thead>
              <tr>
                <th>#</th>
                <th>{t("calibration.gap")}</th>
                {RATINGS.map((r) => <th key={r} title={t(`rating.${r}.hint`)}>{t(`rating.${r}.label`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {steps.map((c, i) => (
                <tr key={i} data-testid={`hole-${i + 1}`}>
                  <td>{i + 1}</td>
                  <td className="num">{mm(c)}</td>
                  {RATINGS.map((r) => (
                    <td key={r}>
                      <input
                        type="radio"
                        name={`hole-${i}`}
                        aria-label={`${i + 1}: ${t(`rating.${r}.label`)}`}
                        className={`rating-${r}`}
                        checked={ratings[i] === r}
                        onChange={() => rate(i, r)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </li>
        <li>
          <strong>{t("calibration.step3")}</strong>
          {result.fits ? (
            <table className="profile-table" data-testid="calibration-result">
              <thead>
                <tr>
                  <th />
                  {FITS.map((f) => <th key={f}>{t(`fit.${f}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th>{t("calibration.now")}</th>
                  {FITS.map((f) => <td key={f}>{mm(current[f])}</td>)}
                </tr>
                <tr className="new">
                  <th>{t("calibration.new")}</th>
                  {FITS.map((f) => <td key={f}>{mm(result.fits![f])}</td>)}
                </tr>
                {result.holeComp !== undefined && (
                  <tr className="new">
                    <th>{t("profile.holeComp")}</th>
                    <td colSpan={3}>{mm(profile.holeComp)} → {mm(result.holeComp)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          ) : null}
          {result.issues.length > 0 && (
            <ul className="issues" data-testid="calibration-issues">
              {result.issues.map((issue, i) => (
                <li key={i} className={issue.severity}>{t(`calibration.issue.${issue.code}`, { hole: issue.hole })}</li>
              ))}
            </ul>
          )}
          <button
            className="primary"
            disabled={!result.fits || saved || saving}
            onClick={() => save((current) => applyCalibration(current, kind, result))}
          >
            {saved ? t("calibration.saved") : t("calibration.save", { profile: profile.material })}
          </button>
          {error && <p className="chat-note error" role="alert" data-testid="calibration-error">{t("calibration.saveFailed", { error })}</p>}
          <button className={`back${saved ? " primary" : ""}`} onClick={onClose} data-testid="calibration-done">
            <Icon name="arrowLeft" /> {t("calibration.close")}
          </button>
        </li>
      </ol>
    </div>
  );
}

const holeDraftKey = (profile: FitProfile, kind: HoleKind) => storageKey(`calibration.${profile.id}.${kind}`);

/** Saved picks per row key; null = row left out. */
function loadHoleDraft(profile: FitProfile, kind: HoleKind): Record<string, number | null> {
  const raw = readJson<unknown>(holeDraftKey(profile, kind), {});
  const out: Record<string, number | null> = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) if (v === null || (typeof v === "number" && v >= 0 && v < HOLE_OFFSETS.length)) out[k] = v;
  }
  return out;
}

/** Heat-set insert and screw hole tests: choose rows, print, pick the best hole per row. */
function HolePanel({ setup, onSetup, profile, onSave, onClose, exportSlot, kind }: Props & { kind: HoleKind }) {
  const { t } = useTranslation();
  const rows = useMemo(() => cleanHoleRows(kind, setup.rows ?? DEFAULT_HOLE_ROWS[kind]), [kind, setup.rows]);
  const [picks, setPicks] = useState(() => loadHoleDraft(profile, kind));
  const { saved, setSaved, saving, error, save } = useSave(onSave);

  useEffect(() => {
    setPicks(loadHoleDraft(profile, kind));
    setSaved(false);
  }, [profile.id, kind]);
  useEffect(() => void writeJson(holeDraftKey(profile, kind), picks), [profile.id, kind, picks]);

  const list: HolePicks = rows.map((r) => picks[holeRowKey(r)]);
  const result = useMemo(() => evaluateHoleTest(profile, rows, list), [profile, rows, list.join()]);
  const pick = (row: HoleRow, v: number | null) => {
    setSaved(false);
    setPicks((p) => ({ ...p, [holeRowKey(row)]: v }));
  };
  const toggleRow = (row: HoleRow, on: boolean) => {
    const keys = new Set(rows.map(holeRowKey));
    if (on) keys.add(holeRowKey(row));
    else keys.delete(holeRowKey(row));
    const next = HOLE_ROW_CHOICES[kind].filter((r) => keys.has(holeRowKey(r)));
    if (next.length) onSetup({ ...setup, rows: next });
  };
  const holeLabel = useHoleLabel();
  const rowLabel = (r: HoleRow) => holeLabel(r.type, r.size);
  const mm = signedMm;

  return (
    <div className="calibration" data-testid="calibration">
      <div className="panel-head">
        <h2 tabIndex={-1} ref={focusHeading}>{t("calibration.title")}</h2>
        <button className="back" onClick={onClose} data-testid="calibration-back"><Icon name="arrowLeft" /> {t("calibration.close")}</button>
      </div>
      <KindTabs setup={setup} onSetup={onSetup} />

      <ol className="steps">
        <li>
          <strong>{t("calibration.step1")}</strong>
          <p className="muted">{t(`calibration.howto.${kind}`)}</p>
          <fieldset className="hole-rows" data-testid="hole-rows">
            <legend>{t("calibration.rows", { max: MAX_HOLE_ROWS })}</legend>
            {HOLE_ROW_CHOICES[kind].map((r) => {
              const on = rows.some((x) => holeRowKey(x) === holeRowKey(r));
              return (
                <label key={holeRowKey(r)} className="check">
                  <input
                    type="checkbox"
                    checked={on}
                    disabled={(on && rows.length === 1) || (!on && rows.length >= MAX_HOLE_ROWS)}
                    onChange={(e) => toggleRow(r, e.target.checked)}
                  />
                  {rowLabel(r)}
                </label>
              );
            })}
          </fieldset>
          <div className="export-inline">{exportSlot}</div>
        </li>
        <li>
          <strong>{t("calibration.holeStep2")}</strong>
          <p className="muted">{t(`calibration.rateHint.${kind}`)}</p>
          <div className="hole-picks">
            {rows.map((r, i) => (
              <fieldset key={holeRowKey(r)} data-testid={`hole-row-${i + 1}`}>
                <legend>{t("calibration.rowN", { n: i + 1 })} · {rowLabel(r)}</legend>
                <div className="hole-choice">
                  {HOLE_OFFSETS.map((o, j) => (
                    <label key={j} title={`${mm(o)} mm`}>
                      <input
                        type="radio"
                        name={`row-${holeRowKey(r)}`}
                        checked={picks[holeRowKey(r)] === j}
                        onChange={() => pick(r, j)}
                        aria-label={t("calibration.holeN", { n: j + 1, row: rowLabel(r) })}
                      />
                      <span>{j + 1}</span>
                    </label>
                  ))}
                  <label className="skip">
                    <input type="radio" name={`row-${holeRowKey(r)}`} checked={picks[holeRowKey(r)] === null} onChange={() => pick(r, null)} />
                    <span>{t("calibration.skipRow")}</span>
                  </label>
                </div>
              </fieldset>
            ))}
          </div>
        </li>
        <li>
          <strong>{t("calibration.step3")}</strong>
          {result.values.length > 0 && (
            <table className="profile-table" data-testid="calibration-result">
              <thead>
                <tr>
                  <th />
                  <th>{t("calibration.now")}</th>
                  <th>{t("calibration.new")}</th>
                </tr>
              </thead>
              <tbody>
                {result.values.map((v) => (
                  <tr key={holeRowKey(v.row)} className="new">
                    <th>{rowLabel(v.row)}</th>
                    <td>{mm(v.from)}</td>
                    <td>{mm(v.to)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {result.values.length > 0 && <p className="muted small">{t("calibration.holeUnit")}</p>}
          {result.issues.length > 0 && (
            <ul className="issues" data-testid="calibration-issues">
              {result.issues.map((issue, i) => (
                <li key={i} className={issue.severity}>{t(`calibration.issue.${issue.code === "incomplete" ? "incompleteRows" : issue.code}`, { hole: issue.hole })}</li>
              ))}
            </ul>
          )}
          <button
            className="primary"
            disabled={result.values.length === 0 || saved || saving}
            onClick={() => save((current) => applyHoleTest(current, kind, result))}
          >
            {saved ? t("calibration.saved") : t("calibration.save", { profile: profile.material })}
          </button>
          {error && <p className="chat-note error" role="alert" data-testid="calibration-error">{t("calibration.saveFailed", { error })}</p>}
          <button className={`back${saved ? " primary" : ""}`} onClick={onClose} data-testid="calibration-done">
            <Icon name="arrowLeft" /> {t("calibration.close")}
          </button>
        </li>
      </ol>
    </div>
  );
}
