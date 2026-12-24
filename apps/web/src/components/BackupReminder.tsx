import { errorText } from "../errorText";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { downloadLibraryBackup } from "../library/backup";
import { REMINDER_CHANGED, reminderDue, snooze } from "../library/reminder";

/** Asks for a backup every few saved versions while the library lives only in this browser. */
export function BackupReminder() {
  const { t } = useTranslation();
  const [due, setDue] = useState(() => reminderDue());
  const [error, setError] = useState<string>();

  useEffect(() => {
    const update = () => setDue(reminderDue());
    window.addEventListener(REMINDER_CHANGED, update);
    return () => window.removeEventListener(REMINDER_CHANGED, update);
  }, []);

  if (!due) return null;
  return (
    <div className="suggestion sidebar-note" data-testid="backup-reminder">
      <strong>{t("reminder.title")}</strong>
      <p>{t("reminder.text", { count: due })}</p>
      {error && <p className="chat-note error">{error}</p>}
      <div className="profile-actions">
        <button className="link" onClick={() => snooze()}>{t("reminder.later")}</button>
        <button className="primary" onClick={() => void downloadLibraryBackup().catch((e: Error) => setError(errorText(e)))}>{t("backup.download")}</button>
      </div>
    </div>
  );
}
