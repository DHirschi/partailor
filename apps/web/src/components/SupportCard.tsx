import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { SUPPORT_URL } from "../mode";
import { SUPPORT_CHANGED, supportDone, supportDue } from "../support";

/** Once, after the tenth download: Partailor is a hobby project, would you like to support it? */
export function SupportCard() {
  const { t } = useTranslation();
  const [due, setDue] = useState(() => supportDue(SUPPORT_URL));
  useEffect(() => {
    const update = () => setDue(supportDue(SUPPORT_URL));
    window.addEventListener(SUPPORT_CHANGED, update);
    return () => window.removeEventListener(SUPPORT_CHANGED, update);
  }, []);
  if (!due) return null;
  return (
    <div className="suggestion sidebar-note" data-testid="support-card">
      <strong>{t("support.title")}</strong>
      <p>{t("support.text")}</p>
      <div className="profile-actions">
        <button className="link" onClick={() => supportDone()}>{t("support.no")}</button>
        <a className="button primary" href={SUPPORT_URL} target="_blank" rel="noreferrer" onClick={() => supportDone()}>
          {t("support.open")}
        </a>
      </div>
    </div>
  );
}
