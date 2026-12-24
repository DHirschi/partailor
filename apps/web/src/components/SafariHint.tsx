import { errorText } from "../errorText";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { library } from "../library/api";
import { downloadLibraryBackup, restoreLibraryFile } from "../library/backup";
import { REMINDER_CHANGED } from "../library/reminder";
import { dismissedAt, dismissSafariHint, moveAsked, moveOfferDue, noteMoveAsked, SAFARI_HINT_CHANGED, safariHintDue } from "../library/safariHint";
import { currentDevice, isStandalone } from "../system/device";

/**
 * Partailor Online on iPhone and iPad. In a Safari tab, once there is something to lose: the 7-day rule and how to
 * move to the Home Screen app with a backup. In the Home Screen app with an empty library: restore that backup.
 */
export function SafariHint() {
  const { t } = useTranslation();
  const ios = currentDevice() === "ios";
  const app = ios && isStandalone();
  const [hasParts, setHasParts] = useState<boolean>();
  const [dismissed, setDismissed] = useState(() => dismissedAt());
  const [asked, setAsked] = useState(() => moveAsked());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!ios) return;
    let live = true;
    const check = () => void library.listParts().then((p) => live && setHasParts(p.length > 0), () => {});
    const onChange = () => {
      setDismissed(dismissedAt());
      setAsked(moveAsked());
    };
    check();
    // A save bumps the backup counter, so the first saved part shows the card right away.
    window.addEventListener(REMINDER_CHANGED, check);
    window.addEventListener(SAFARI_HINT_CHANGED, onChange);
    return () => {
      live = false;
      window.removeEventListener(REMINDER_CHANGED, check);
      window.removeEventListener(SAFARI_HINT_CHANGED, onChange);
    };
  }, [ios]);

  if (hasParts === undefined) return null;

  if (moveOfferDue({ iosApp: app, hasParts, asked })) {
    const restore = async (file: File) => {
      setBusy(true);
      setError(undefined);
      try {
        await restoreLibraryFile(file);
        noteMoveAsked();
        window.location.reload();
      } catch (e) {
        setError(errorText(e));
        setBusy(false);
      }
    };
    return (
      <div className="suggestion sidebar-note" data-testid="move-offer">
        <strong>{t("safariHint.moveTitle")}</strong>
        <p>{t("safariHint.moveText")}</p>
        {error && <p className="chat-note error">{t("backup.failed", { error })}</p>}
        <div className="profile-actions">
          <button className="link" onClick={() => noteMoveAsked()}>{t("safariHint.moveNo")}</button>
          <button className="primary" disabled={busy} onClick={() => fileRef.current?.click()}>{t(busy ? "backup.restoring" : "backup.restore")}</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])} />
        </div>
      </div>
    );
  }

  if (!safariHintDue({ iosTab: ios && !app, hasParts, ...(dismissed !== undefined ? { dismissedAt: dismissed } : {}) })) return null;
  return (
    <div className="suggestion sidebar-note" data-testid="safari-hint">
      <strong>{t("safariHint.title")}</strong>
      <p>{t("safariHint.text")}</p>
      {error && <p className="chat-note error">{error}</p>}
      <div className="profile-actions">
        <button className="link" onClick={() => dismissSafariHint()}>{t("safariHint.ok")}</button>
        <button className="primary" onClick={() => void downloadLibraryBackup().catch((e: Error) => setError(errorText(e)))}>{t("backup.download")}</button>
      </div>
    </div>
  );
}
