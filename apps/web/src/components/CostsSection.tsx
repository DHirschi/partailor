import { errorText } from "../errorText";
import { DEFAULT_LIFE_HOURS, DEFAULT_WATTS, MATERIALS, MAX_CURRENCY, wearPerHour, type CostSettings, type PrinterSpec } from "@partailor/core";
import { useTranslation } from "react-i18next";
import { saveCosts, useCosts } from "../costs";
import { toast } from "../toast";
import { RateField } from "./RateField";

/**
 * Settings → Print costs: spool prices for every material, electricity and wear. The printer's power is set with the
 * printer. Every field saves on its own.
 */
export function CostsSection({ printer }: { printer: PrinterSpec }) {
  const { t, i18n } = useTranslation();
  const costs = useCosts();
  const money = (n: number) => `${n.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${costs.currency}`.trim();
  const save = (next: CostSettings) => saveCosts(next).catch((e: Error) => toast(errorText(e)));
  const set = <K extends "perKwh" | "printerPrice" | "lifeHours" | "upkeepPerHour">(key: K, v: number | undefined) => {
    const next = { ...costs };
    if (v === undefined) delete next[key];
    else next[key] = v;
    void save(next);
  };
  const wear = wearPerHour(costs);

  return (
    <section id="settings-costs" data-testid="costs">
      <h3>{t("costs.title")}</h3>
      <p className="muted">{t("costs.hint")}</p>

      <h4>{t("costs.filament")}</h4>
      <div className="cost-grid">
        {MATERIALS.map((m) => (
          <label className="field" key={m}>
            {t("costs.perKg", { material: m })}
            <RateField
              value={costs.perKg[m]}
              max={1000}
              placeholder={t("costs.notSet")}
              onChange={(n) => {
                const perKg = { ...costs.perKg };
                if (n === undefined) delete perKg[m];
                else perKg[m] = n;
                void save({ ...costs, perKg });
              }}
              testId={`cost-kg-${m}`}
            />
          </label>
        ))}
        <label className="field">
          {t("costs.currency")}
          <input
            type="text"
            maxLength={MAX_CURRENCY}
            defaultValue={costs.currency}
            key={costs.currency}
            onBlur={(e) => e.target.value.trim() !== costs.currency && void save({ ...costs, currency: e.target.value })}
            data-testid="cost-currency"
          />
        </label>
      </div>

      <h4>{t("costs.power")}</h4>
      <div className="cost-grid">
        <label className="field">
          {t("costs.perKwh")}
          <RateField value={costs.perKwh} max={10} placeholder={t("costs.notSet")} onChange={(n) => set("perKwh", n)} testId="cost-kwh" />
        </label>
      </div>
      <p className="muted small" data-testid="cost-watts-note">{t("costs.wattsNote", { printer: printer.name, watts: printer.watts ?? DEFAULT_WATTS })}</p>

      <h4>{t("costs.wear")}</h4>
      <div className="cost-grid">
        <label className="field">
          {t("costs.printerPrice")}
          <RateField value={costs.printerPrice} max={100000} placeholder={t("costs.notSet")} onChange={(n) => set("printerPrice", n)} testId="cost-printer-price" />
        </label>
        <label className="field">
          {t("costs.lifeHours")}
          <RateField value={costs.lifeHours} min={1} max={100000} placeholder={String(DEFAULT_LIFE_HOURS)} onChange={(n) => set("lifeHours", n)} testId="cost-life" />
        </label>
        <label className="field">
          {t("costs.upkeep")}
          <RateField value={costs.upkeepPerHour} max={100} placeholder={t("costs.notSet")} onChange={(n) => set("upkeepPerHour", n)} testId="cost-upkeep" />
        </label>
      </div>
      <p className="muted small" data-testid="cost-wear">
        {wear === undefined ? t("costs.wearHint") : t("costs.wearResult", { amount: money(wear) })}
      </p>
    </section>
  );
}
