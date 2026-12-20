import { useTranslation } from "react-i18next";
import { useAuth } from "./AuthGate";

/** Opened from outside the home network while no password is set: the server only lets this browser look. */
export function OutsideBanner({ onSetPassword }: { onSetPassword: () => void }) {
  const { t } = useTranslation();
  const { status } = useAuth();
  if (!status.outside) return null;
  return (
    <div className="outside-banner" role="alert" data-testid="outside-banner">
      <span>
        <strong>{t("outside.title")}</strong> {t("outside.text")}
      </span>
      <button className="primary" onClick={onSetPassword}>{t("outside.button")}</button>
    </div>
  );
}
