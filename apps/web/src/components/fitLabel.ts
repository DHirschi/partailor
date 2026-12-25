import type { FitUse } from "@partailor/core";
import { useTranslation } from "react-i18next";

/** The size of a fit in words: "Ø 22 mm", "60 × 22 mm", or "Gap". */
export function useFitSize(): (u: FitUse) => string {
  const { t } = useTranslation();
  const num = (n: number) => String(n).replace(".", t("probe.decimal"));
  return (u) => (u.kind === "gap" ? t(`probe.gap.${u.mate}`) : u.kind === "pocket" ? `${u.size.map(num).join(" × ")} mm` : `Ø ${num(u.size[0]!)} mm`);
}
