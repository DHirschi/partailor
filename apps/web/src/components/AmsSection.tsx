import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { followAms, lastFilament, setFollowAms } from "../ams";
import { filament, type FilamentAnswer } from "../system/api";

/** Home Assistant add-on: which filament the AMS has loaded, and whether the material follows it. */
export function AmsSection() {
  const { t } = useTranslation();
  const [answer, setAnswer] = useState<FilamentAnswer | undefined>(() => lastFilament());
  const [follow, setFollow] = useState(() => followAms());
  useEffect(() => {
    filament().then(setAnswer, () => undefined);
  }, []);
  if (!answer || (!answer.available && answer.reason === "not_addon")) return null;
  const active = answer.available ? answer.active : null;
  const status = !answer.available
    ? t(answer.reason === "no_api" ? "ams.noApi" : "ams.error")
    : answer.slots === 0
      ? t("ams.noSlots")
      : !active
        ? t("ams.noneActive")
        : active.material
          ? t("ams.active", { slot: active.label, filament: active.name || active.type, material: active.material })
          : t("ams.unknown", { slot: active.label, type: active.type });
  return (
    <section data-testid="ams">
      <h3>{t("ams.title")} <span className="beta-chip" title={t("beta.untested")}>Beta</span></h3>
      <p className="small" data-testid="ams-status">
        {active?.color && <span className="ams-swatch" style={{ background: active.color }} aria-hidden="true" />}
        {status}
      </p>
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
