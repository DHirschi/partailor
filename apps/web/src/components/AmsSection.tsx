import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../errorText";
import { chooseAmsPrinter, followAms, lastFilament, setFollowAms } from "../ams";
import { filament, type FilamentAnswer } from "../system/api";

/** Home Assistant add-on: which filament the AMS of the profile's printer has loaded, and whether the material follows it. */
export function AmsSection({ printer }: { printer: string }) {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<FilamentAnswer | undefined>(() => lastFilament());
  const [follow, setFollow] = useState(() => followAms());
  const [error, setError] = useState<string>();
  useEffect(() => {
    let current = true;
    filament(printer).then((a) => current && setAnswer(a), () => undefined);
    return () => {
      current = false;
    };
  }, [printer]);
  if (!answer || (!answer.available && answer.reason === "not_addon")) return null;
  const active = answer.available ? answer.active : null;
  const status = !answer.available
    ? t(answer.reason === "no_api" ? "ams.noApi" : "ams.error")
    : answer.slots === 0
      ? t("ams.noSlots")
      : answer.why
        ? t(`ams.${answer.why}`, { printer })
        : !active
        ? t("ams.noneActive")
        : active.material
          ? t("ams.active", { slot: active.label, filament: active.name || active.type, material: active.material })
          : t("ams.unknown", { slot: active.label, type: active.type });
  const matched = answer.available ? answer.printers.find((p) => p.id === answer.match) : undefined;
  // One printer that belongs to the profile's needs no choice.
  const choosing = answer.available && answer.printers.length > 0 && (answer.printers.length > 1 || answer.choice !== null || !answer.match);
  async function choose(device: string) {
    setError(undefined);
    try {
      setAnswer(await chooseAmsPrinter(printer, device || null));
    } catch (e) {
      setError(errorText(e));
    }
  }
  return (
    <section id="settings-ams" data-testid="ams">
      <h3>{t("ams.title")} <span className="beta-chip" title={t("beta.untested")}>Beta</span></h3>
      <p className="small" data-testid="ams-status">
        {active?.color && <span className="ams-swatch" style={{ background: active.color }} aria-hidden="true" />}
        {status}
      </p>
      {answer.available && choosing && (
        <label className="field">
          <span>{t("ams.printer", { printer })}</span>
          <select data-testid="ams-printer" value={answer.choice ?? ""} onChange={(e) => void choose(e.target.value)}>
            <option value="">{answer.choice === null && matched ? t("ams.autoIs", { name: matched.name }) : t("ams.auto")}</option>
            {answer.printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            {answer.choice && answer.choice !== "none" && !answer.printers.some((p) => p.id === answer.choice) && <option value={answer.choice}>{t("ams.gone")}</option>}
            <option value="none">{t("ams.noAms")}</option>
          </select>
        </label>
      )}
      {error && <p className="error small">{error}</p>}
      {answer.available && answer.slots > 0 && (
        <label className="choice">
          <input
            type="checkbox"
            checked={follow}
            data-testid="ams-follow"
            onChange={(e) => {
              setFollow(e.target.checked);
              setFollowAms(e.target.checked);
            }}
          />
          {t("ams.follow")}
        </label>
      )}
    </section>
  );
}
