import { useTranslation } from "react-i18next";
import type { PrintReminder } from "../part/reminders";
import { fixed } from "../num";
import { useFitSize } from "./fitLabel";
import { RateProbe } from "./RateProbe";
import { RateVersion } from "./RateVersion";

interface Props {
  reminder: PrintReminder;
  /** Rated: the reminder is done and the profile suggestion may change. */
  onRated: () => void;
  onSnooze: () => void;
  onForget: () => void;
  onError: (e: Error) => void;
}

/** Some hours after an export: "Did you print it? How did it fit?" */
export function PrintReminderCard({ reminder, onRated, onSnooze, onForget, onError }: Props) {
  const { t } = useTranslation();
  const size = useFitSize();
  const { probe } = reminder;
  const later = (
    <>
      <button className="link" onClick={onSnooze} data-testid="remind-later">{t("remind.notYet")}</button>
      <button className="link" onClick={onForget} data-testid="remind-forget">{t("remind.notPrinted")}</button>
    </>
  );
  if (probe) {
    const { use } = probe;
    return (
      <section className="print-reminder" data-testid="print-reminder">
        <p className="print-reminder-title">
          <strong>{t("remind.probeTitle", { fit: `${size(use)} · ${t(`fit.${use.fit}`)}` })}</strong>
        </p>
        <p className="muted small">{t("feedback.mateLabel")} {t(`feedback.mateShort.${use.mate}`)} · {t("probe.clearance", { mm: fixed(probe.clearance, 2) })}. {t("remind.why")}</p>
        <RateProbe probe={probe} name="reminder" label={t("remind.how")} extra={later} onSaved={onRated} onError={onError} />
      </section>
    );
  }
  return (
    <section className="print-reminder" data-testid="print-reminder">
      <p className="print-reminder-title">
        <strong>{t("remind.title", { name: reminder.name, n: reminder.n })}</strong>
      </p>
      <p className="muted small">{t("remind.why")}</p>
      <RateVersion
        partId={reminder.partId}
        n={reminder.n}
        label={t("remind.how")}
        extra={later}
        {...(reminder.rating ? { answered: reminder.rating } : {})}
        onSaved={onRated}
        // The part or version is gone: nothing left to rate.
        onError={onForget}
      />
    </section>
  );
}
