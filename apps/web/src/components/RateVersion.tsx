import { detectFits, FITS, MATES, parseCustomizer, type DetectedFit, type Fit, type Mate, type Severity } from "@partailor/core";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { library, RATINGS, type Rating } from "../library/api";

export const RATING_ICON: Record<Rating, string> = { fits: "✓", tight: "⊖", loose: "⊕" };
const ICON = RATING_ICON;

interface Props {
  partId: string;
  n: number;
  /** Shown before the rating buttons; defaults to "Printed? How did it fit?". */
  label?: ReactNode;
  /** More buttons next to the ratings, e.g. "Not yet" on the reminder card. */
  extra?: ReactNode;
  /** Answered on the phone already: only the fit is still to be chosen. */
  answered?: Rating;
  onSaved: () => void;
  onError: (e: Error) => void;
}

/**
 * Print feedback for one saved version: pick how it fitted, then which fit and against what, so the feedback can
 * refine the profile the part was printed with.
 */
export function RateVersion({ partId, n, label, extra, answered, onSaved, onError }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<Draft>();

  async function startRating(rating: Rating) {
    // Pre-select the fit the part uses, read from its customizer parameters.
    let detected: DetectedFit[] = [];
    try {
      const full = await library.getVersion(partId, n);
      if (full) detected = detectFits(parseCustomizer(full.code), full.values as never, full.code);
    } catch {
      // fall back to the general choice
    }
    setDraft({ rating, fit: detected[0]?.fit ?? "", mate: detected[0]?.mate ?? "external", severity: 1, note: "", detected });
  }

  useEffect(() => {
    if (answered) void startRating(answered);
    // Only when the answer arrives; going back to the buttons stays possible.
  }, [answered, partId, n]);

  function save(d: Draft) {
    library.addFeedback(partId, n, {
      rating: d.rating,
      ...(d.fit ? { fit: d.fit, mate: d.mate } : {}),
      ...(d.rating !== "fits" ? { severity: d.severity } : {}),
      ...(d.note.trim() ? { note: d.note.trim() } : {}),
    }).then(() => {
      setDraft(undefined);
      onSaved();
    }, onError);
  }

  return (
    <>
      {draft ? (
        <form
          className="rate-form"
          data-testid="rate-form"
          onSubmit={(e) => {
            e.preventDefault();
            save(draft);
          }}
        >
          <strong className={`rating-${draft.rating}`}>{ICON[draft.rating]} {t(`feedback.${draft.rating}`)}</strong>
          <label className="small">
            {t("feedback.which")}
            <select value={draft.fit} onChange={(e) => {
              const fit = e.target.value as Fit | "";
              setDraft({ ...draft, fit, mate: draft.detected.find((d) => d.fit === fit)?.mate ?? draft.mate });
            }}>
              <option value="">{t("feedback.overall")}</option>
              {FITS.map((f) => <option key={f} value={f}>{t(`fit.${f}`)}</option>)}
            </select>
          </label>
          {draft.detected.length > 0 && (
            <span className="muted small">
              {t("feedback.inPart")}: {draft.detected.map((d) => `${d.name} = ${t(`fit.${d.fit}`)}`).join(", ")}
            </span>
          )}
          {draft.fit && (
            <label className="small">
              {t("feedback.mateLabel")}
              <select value={draft.mate} onChange={(e) => setDraft({ ...draft, mate: e.target.value as Mate })}>
                {MATES.map((m) => <option key={m} value={m}>{t(`feedback.mate.${m}`)}</option>)}
              </select>
            </label>
          )}
          {draft.rating !== "fits" && (
            <SeverityChoice name={`${partId}-${n}`} value={draft.severity} onChange={(severity) => setDraft({ ...draft, severity })} />
          )}
          <input className="small" placeholder={t("library.feedbackNote")} value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} maxLength={200} />
          <div className="rate-buttons">
            <button type="submit" className="primary">{t("library.save")}</button>
            <button type="button" className="link" onClick={() => setDraft(undefined)}>{t("part.cancel")}</button>
          </div>
        </form>
      ) : (
        <div className="rate">
          <span className="small muted">{label ?? t("library.printed")}</span>
          <div className="rate-buttons">
            {RATINGS.map((r) => (
              <button key={r} className={`rating-btn rating-${r}`} onClick={() => void startRating(r)}>
                {ICON[r]} {t(`feedback.${r}`)}
              </button>
            ))}
            {extra}
          </div>
        </div>
      )}
    </>
  );
}

/** Too tight or too loose: slightly or clearly. */
export function SeverityChoice({ name, value, onChange }: { name: string; value: Severity; onChange: (s: Severity) => void }) {
  const { t } = useTranslation();
  return (
    <div className="small severity" role="radiogroup" aria-label={t("feedback.howMuch")}>
      {([1, 2] as const).map((s) => (
        <label key={s}>
          <input type="radio" name={`severity-${name}`} checked={value === s} onChange={() => onChange(s)} />
          {t(s === 1 ? "feedback.slightly" : "feedback.clearly")}
        </label>
      ))}
    </div>
  );
}

interface Draft {
  rating: Rating;
  fit: Fit | "";
  mate: Mate;
  severity: Severity;
  note: string;
  detected: DetectedFit[];
}
