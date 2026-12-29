import { heldCount, materialName, type Held, type Mate, type Fit, type ProbeRating } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { library } from "../library/api";
import { fixed } from "../num";
import type { DueHold } from "../part/hold";
import { Icon } from "./Icon";

const ANSWERS = [["yes", "fits"], ["looser", "loose"], ["broken", "tight"]] as const;

/** Months after a press fit was rated "fits": "Does it still hold?" */
export function HoldCard({ question: q, onAnswered, onLater, onError }: { question: DueHold; onAnswered: () => void; onLater: () => void; onError: (e: Error) => void }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const answer = (held: Held) => {
    setBusy(true);
    const { mate, fit, clearance, of, name } = q;
    library.addProbeRating(q.profile.id, { kind: "gap", size: [], mate, fit, clearance, held, of, part: name }).then(onAnswered, (e: Error) => {
      setBusy(false);
      onError(e);
    });
  };
  return (
    <section className="print-reminder" data-testid="hold-card">
      <p className="print-reminder-title">
        <strong>{q.name ? t("hold.title", { name: q.version === undefined ? q.name : `${q.name} v${q.version}` }) : t("hold.titleUnnamed")}</strong>
      </p>
      <p className="muted small">
        {t("hold.about", { fit: t(`fit.${q.fit}`), mate: t(`feedback.mateShort.${q.mate}`), material: materialName(q.profile), mm: fixed(q.clearance, 2), date: new Date(q.since).toLocaleDateString(i18n.language) })} {t("hold.why")}
      </p>
      <div className="rate">
        <div className="rate-buttons">
          {ANSWERS.map(([held, look]) => (
            <button key={held} className={`rating-btn rating-${look}`} disabled={busy} onClick={() => answer(held)} data-testid={`hold-${held}`}>
              {t(`hold.${held}`)}
            </button>
          ))}
          <button className="link" disabled={busy} onClick={onLater} data-testid="hold-later">{t("hold.later")}</button>
          <button className="link" disabled={busy} onClick={() => answer("gone")} data-testid="hold-gone">{t("hold.gone")}</button>
        </div>
      </div>
    </section>
  );
}

export type HeldRating = ProbeRating & { held: Held };

/** "Still tight after months: 2 of 3" for the clearance a fit has now; nothing while nobody was asked. */
export function HeldNote({ holds, clearance, mate, fit, short }: { holds: readonly HeldRating[]; /** For the narrow table. */ short?: boolean; clearance: number; mate: Mate; fit: Fit }) {
  const { t } = useTranslation();
  const n = heldCount(holds, mate, fit, clearance);
  return n ? <small className={`fit-source ${n.held < n.of ? "probe-warn" : "muted"}`} title={short ? t("hold.count", n) : undefined} data-testid={`held-${mate}-${fit}`}>{t(short ? "hold.short" : "hold.count", n)}</small> : null;
}

/** The answers so far, newest first; a wrong one can be taken out, and the app asks again. */
export function Holds({ holds, onRemove }: { holds: readonly HeldRating[]; onRemove: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="profile-history" data-testid="profile-holds">
      <strong className="small">{t("hold.list", { count: holds.length })}</strong>
      <ul className="feedback profile-probes">
        {[...holds].reverse().map((h) => (
          <li key={h.id} className="rating">
            <span>
              <span className="muted">{new Date(h.createdAt).toLocaleDateString(i18n.language)}</span> {h.part || t("otherTools.unnamed")} · {fixed(h.clearance, 2)} mm: {t(`hold.${h.held}`)}
              <span className="muted"> · {t(`fit.${h.fit}`)}, {t(`feedback.mateShort.${h.mate}`)}</span>
            </span>
            <button className="link" aria-label={t("hold.remove")} onClick={() => onRemove(h.id)}><Icon name="x" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}
