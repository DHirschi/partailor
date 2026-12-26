import { fitCard, FITS, MATES, mateFits, MAX_OTHER_PART, type Fit, type FitProfile, type Mate } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../design/api";
import { HelpLink } from "../help/HelpLink";
import { fixed } from "../num";
import { Icon } from "./Icon";
import { RateProbe } from "./RateProbe";

interface Props {
  profile: FitProfile;
  /** Absent while ratings cannot be saved. */
  onRated?: () => void;
  onError?: (e: Error) => void;
}

/** The profile for parts designed elsewhere: the fit card to paste into an AI, and rating what came out of it. */
export function OtherTools({ profile, onRated, onError }: Props) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<boolean>();
  const [shown, setShown] = useState(false);
  const [rating, setRating] = useState(false);
  const card = fitCard(profile);
  const measured = profile.calibratedAt.printed || profile.calibratedAt.external;
  const copy = async () => {
    const ok = await copyText(card);
    setCopied(ok);
    if (ok) setTimeout(() => setCopied(undefined), 2000);
    else setShown(true);
  };
  return (
    <div className="other-tools" data-testid="other-tools">
      <button className="link" onClick={() => setOpen((o) => !o)} aria-expanded={open} data-testid="other-tools-toggle">
        <Icon name="chevronDown" size={14} className={open ? "fold-arrow" : "fold-arrow folded"} /> {t("otherTools.title")}
      </button>
      {open && (
        <div className="other-tools-body">
          <p className="small muted">{t("otherTools.hint")} <HelpLink id="other-tools" about={t("otherTools.title")} /></p>
          {!measured && <p className="small" data-testid="fit-card-start">{t("otherTools.notMeasured")}</p>}
          <button onClick={() => void copy()} data-testid="fit-card-copy">{t(copied ? "otherTools.copied" : "otherTools.copy")}</button>
          {copied === false && <p className="small error">{t("otherTools.failed")}</p>}
          <button className="link" onClick={() => setShown((s) => !s)} aria-expanded={shown}>{t("otherTools.show")}</button>
          {shown && <textarea readOnly rows={10} value={card} aria-label={t("otherTools.title")} onFocus={(e) => e.currentTarget.select()} spellCheck={false} data-testid="fit-card" />}
          {onRated && <button className="link" onClick={() => setRating((r) => !r)} aria-expanded={rating} data-testid="rate-other-toggle">{t("otherTools.rate")}</button>}
          {onRated && rating && (
            <RateOther
              profile={profile}
              onRated={() => {
                setRating(false);
                onRated();
              }}
              onError={onError}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** Rates a part designed elsewhere with the profile's clearance: a rating of that fit, without a part in the library. */
function RateOther({ profile, onRated, onError }: { profile: FitProfile; onRated: () => void; onError?: (e: Error) => void }) {
  const { t } = useTranslation();
  const [part, setPart] = useState("");
  const [mate, setMate] = useState<Mate>("printed");
  const [fit, setFit] = useState<Fit>("slide");
  const clearance = mateFits(profile, mate)[fit];
  return (
    <div className="rate-other" data-testid="rate-other">
      <label className="field">
        {t("otherTools.part")}
        <input type="text" value={part} onChange={(e) => setPart(e.target.value)} maxLength={MAX_OTHER_PART} placeholder={t("otherTools.partPlaceholder")} />
      </label>
      <label className="field">
        {t("feedback.which")}
        <select value={fit} onChange={(e) => setFit(e.target.value as Fit)} data-testid="rate-other-fit">
          {FITS.map((f) => <option key={f} value={f}>{t(`fit.${f}`)}</option>)}
        </select>
      </label>
      <label className="field">
        {t("feedback.mateLabel")}
        <select value={mate} onChange={(e) => setMate(e.target.value as Mate)} data-testid="rate-other-mate">
          {MATES.map((m) => <option key={m} value={m}>{t(`feedback.mate.${m}`)}</option>)}
        </select>
      </label>
      <p className="small muted">{t("otherTools.rateHint", { mm: fixed(clearance, 2) })}</p>
      <RateProbe
        probe={{ profileId: profile.id, use: { kind: "gap", size: [], fit, mate }, clearance, part }}
        name="other"
        label={t("otherTools.how")}
        onSaved={onRated}
        onError={(e) => onError?.(e)}
      />
    </div>
  );
}
