import { useTranslation } from "react-i18next";
import { applyUpdate, useUpdateReady } from "../system/swUpdate";

/** Partailor Online: a new version is ready; reloading switches to it. */
export function UpdateReady() {
  const { t } = useTranslation();
  if (!useUpdateReady()) return null;
  return (
    <div className="update-ready" role="status" data-testid="update-ready">
      <span>{t("swUpdate.ready")}</span>
      <button className="primary" onClick={applyUpdate}>{t("swUpdate.reload")}</button>
    </div>
  );
}
