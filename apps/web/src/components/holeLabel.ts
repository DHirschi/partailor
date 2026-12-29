import type { ClearanceChange, HoleType } from "@partailor/core";
import { useTranslation } from "react-i18next";
import { screwSize } from "../num";

/** "M3 insert", "Wood screw 3.5 mm cuts its own thread": the name of a calibrated screw hole. */
export function useHoleLabel(): (type: HoleType, size: string) => string {
  const { t, i18n } = useTranslation();
  const size = (name: string) =>
    name.startsWith("wood") ? `${t("calibration.wood")} ${Number(name.slice(4)).toLocaleString(i18n.language)} mm` : screwSize(name, i18n.language);
  return (type, name) => t(`calibration.holeRow.${type}`, { size: size(name) });
}

/** "Slides · Printed into printed": the name of a clearance in a profile's history or a comparison. */
export function useClearanceLabel(): (what: ClearanceChange["what"]) => string {
  const { t } = useTranslation();
  const holeLabel = useHoleLabel();
  return (what) => {
    if (what === "holeComp") return t("profile.holeComp");
    const [table, fit, ...rest] = what.split(".");
    return table === "hole" ? holeLabel(fit as HoleType, rest.join(".")) : `${t(`fit.${fit}`)} · ${t(`profile.${table}`)}`;
  };
}
