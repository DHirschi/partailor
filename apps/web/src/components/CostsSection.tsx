import { errorText } from "../errorText";
import { DEFAULT_LIFE_HOURS, DEFAULT_WATTS, MATERIALS, MAX_CURRENCY, wearPerHour, type CostSettings, type PrinterSpec } from "@partailor/core";
import { useTranslation } from "react-i18next";
import { saveCosts, useCosts } from "../costs";
import { toast } from "../toast";
import { RateField } from "./RateField";

/**
 * Settings → Print costs: spool prices for every material, electricity and wear. A printer's power and its own wear
 * values are set with the printer. Every field saves on its own.
 */
export function CostsSection({ printer }: { printer: PrinterSpec }) {
  const { t, i18n } = useTranslation();
  const costs = useCosts();
  const money = (n: number) => `${n.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${costs.currency}`.trim();
  const save = (change: (current: CostSettings) => CostSettings) => saveCosts(change).catch((e: Error) => toast(errorText(e)));
  const set = <K extends "perKwh" | "printerPrice" | "lifeHours" | "upkeepPerHour">(key: K, v: number | undefined) => {
    void save((current) => {
      const next = { ...current };
      if (v === undefined) delete next[key];
      else next[key] = v;
      return next;
    });
  };
  const wear = wearPerHour(costs, printer);
  const own = printer.price !== undefined || printer.lifeHours !== undefined || printer.upkeepPerHour !== undefined;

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
                void save((current) => {
                  const perKg = { ...current.perKg };
                  if (n === undefined) delete perKg[m];
                  else perKg[m] = n;
                  return { ...current, perKg };
                });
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
            onBlur={(e) => {
              const currency = e.target.value;
              if (currency.trim() !== costs.currency) void save((current) => ({ ...current, currency }));
            }}
            data-testid="cost-currency"
          />
        </label>
      </div>

      <p className="muted small">{t("costs.ownMaterials")}</p>

      <h4>{t("costs.power")}</h4>
      <div className="cost-grid">
        <label className="field">
          {t("costs.perKwh")}
          <RateField value={costs.perKwh} max={10} placeholder={t("costs.notSet")} onChange={(n) => set("perKwh", n)} testId="cost-kwh" />
        </label>
      </div>
      <p className="muted small" data-testid="cost-watts-note">{t("costs.wattsNote", { printer: printer.name, watts: printer.watts ?? DEFAULT_WATTS })}</p>

      <h4>{t("costs.wear")}</h4>
      <p className="muted small">{t("costs.wearHint")}</p>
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
        {wear !== undefined && `${t(own ? "costs.wearOwn" : "costs.wearPrinter", { printer: printer.name, amount: money(wear) })} `}
        <button type="button" className="link" onClick={() => document.getElementById("settings-printers")?.scrollIntoView({ block: "start" })} data-testid="cost-to-printers">{t("costs.toPrinters")}</button>
      </p>
    </section>
  );
}
