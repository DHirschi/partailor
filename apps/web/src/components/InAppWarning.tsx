import { useState } from "react";
import { useTranslation } from "react-i18next";
import { isInAppBrowser } from "../system/inAppBrowser";
import { toast } from "../toast";

const KEY = "partailor-online.inAppWarningClosed";

/** Partailor Online opened inside Instagram, Facebook & co.: parts saved there are easily lost. */
export function InAppWarning() {
  const { t } = useTranslation();
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem(KEY) === "1";
    } catch {
      return false;
    }
  });
  if (closed || typeof navigator === "undefined" || !isInAppBrowser(navigator.userAgent)) return null;
  const close = () => {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      // private mode
    }
    setClosed(true);
  };
  const copy = () =>
    void navigator.clipboard?.writeText(window.location.href).then(
      () => toast(t("inApp.copied")),
      () => {},
    );
  return (
    <div className="suggestion sidebar-note storage-warning" role="alert" data-testid="in-app-warning">
      <strong>{t("inApp.title")}</strong>
      <p>{t("inApp.text")}</p>
      <div className="profile-actions">
        <button className="link" onClick={close}>{t("inApp.close")}</button>
        <button className="primary" onClick={copy}>{t("inApp.copy")}</button>
      </div>
    </div>
  );
}
