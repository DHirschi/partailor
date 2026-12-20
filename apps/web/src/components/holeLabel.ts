import type { HoleType } from "@partailor/core";
import { useTranslation } from "react-i18next";

/** "M3 insert", "Wood screw 3.5 mm cuts its own thread": the name of a calibrated screw hole. */
export function useHoleLabel(): (type: HoleType, size: string) => string {
  const { t, i18n } = useTranslation();
  const size = (name: string) =>
    name.startsWith("wood") ? `${t("calibration.wood")} ${Number(name.slice(4)).toLocaleString(i18n.language)} mm` : name;
  return (type, name) => t(`calibration.holeRow.${type}`, { size: size(name) });
}
