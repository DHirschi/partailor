import { useTranslation } from "react-i18next";
import { feedbackUrl } from "../beta";

/** For a beta feature whose printed result has not been checked yet. */
export function UntestedNote() {
  const { t } = useTranslation();
  return (
    <p className="untested-note small" data-testid="untested-note">
      <span className="beta-chip">Beta</span> {t("beta.untested")}{" "}
      <a href={feedbackUrl()} target="_blank" rel="noreferrer">{t("beta.feedbackShort")}</a>
    </p>
  );
}
