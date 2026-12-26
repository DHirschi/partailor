import type { ProbePrint } from "../part/reminders";
import type { Severity } from "@partailor/core";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { library, RATINGS, type Rating } from "../library/api";
import { RATING_ICON, SeverityChoice } from "./RateVersion";

interface Props {
  probe: ProbePrint;
  /** Tells the radio buttons of several forms on the page apart. */
  name: string;
  label?: ReactNode;
  /** More buttons next to the ratings, e.g. "Not yet" on the reminder card. */
  extra?: ReactNode;
  onSaved: () => void;
  onError: (e: Error) => void;
}

/** Rates a test piece. Its fit is known, so "fits" is one tap; the others only ask by how much. */
export function RateProbe({ probe, name, label, extra, onSaved, onError }: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<{ rating: Rating; severity: Severity }>();
  const [busy, setBusy] = useState(false);

  function save(rating: Rating, severity: Severity) {
    setBusy(true);
    library.addProbeRating(probe.profileId, { ...probe.use, clearance: probe.clearance, rating, severity, ...(probe.part === undefined ? {} : { part: probe.part }) }).then(onSaved, (e: Error) => {
      setBusy(false);
      onError(e);
    });
  }

  if (draft) {
    return (
      <form
        className="rate-form"
        data-testid="rate-probe-form"
        onSubmit={(e) => {
          e.preventDefault();
          save(draft.rating, draft.severity);
        }}
      >
        <strong className={`rating-${draft.rating}`}>{RATING_ICON[draft.rating]} {t(`feedback.${draft.rating}`)}</strong>
        <SeverityChoice name={name} value={draft.severity} onChange={(severity) => setDraft({ ...draft, severity })} />
        <div className="rate-buttons">
          <button type="submit" className="primary" disabled={busy}>{t("library.save")}</button>
          <button type="button" className="link" onClick={() => setDraft(undefined)}>{t("part.cancel")}</button>
        </div>
      </form>
    );
  }
  return (
    <div className="rate" data-testid="rate-probe">
      <span className="small muted">{label ?? t("library.printed")}</span>
      <div className="rate-buttons">
        {RATINGS.map((r) => (
          <button key={r} className={`rating-btn rating-${r}`} disabled={busy} onClick={() => (r === "fits" ? save(r, 1) : setDraft({ rating: r, severity: 1 }))}>
            {RATING_ICON[r]} {t(`feedback.${r}`)}
          </button>
        ))}
        {extra}
      </div>
    </div>
  );
}
