import { useTranslation } from "react-i18next";
import type { Feedback } from "../library/api";
import { RATING_ICON } from "./RateVersion";

/** "Too tight (clearly) · Slides, real parts": one rating in words. */
export function RatingText({ f }: { f: Pick<Feedback, "rating" | "severity" | "fit" | "mate"> }) {
  const { t } = useTranslation();
  return (
    <>
      {RATING_ICON[f.rating]} {t(`feedback.${f.rating}`)}
      {f.rating !== "fits" && f.severity === 2 && ` (${t("feedback.clearly")})`}
      {f.fit && f.mate && <span className="muted"> · {t(`fit.${f.fit}`)}, {t(`feedback.mateShort.${f.mate}`)}</span>}
    </>
  );
}
