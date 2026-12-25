import { HelpLink } from "../help/HelpLink";
import { findOwnMaterial, BRIMS, costRates, formatDuration, hasNoCosts, printCost, layersFor, PATTERNS, SUPPORTS, type FilamentEstimate, type Material, type Nozzle, type PrinterSpec, type PrintSettings } from "@partailor/core";
import { useCosts } from "../costs";
import { useOwnMaterials } from "../materials";
import { useTranslation } from "react-i18next";
import { NumField } from "./NumField";

interface Props {
  settings: PrintSettings;
  /** The code carries its own settings (from Claude or the user); otherwise the defaults apply. */
  fromCode: boolean;
  onChange: (next: PrintSettings) => void;
  /** Filament use of the rendered part, when there is one. */
  estimate?: FilamentEstimate;
  /** Estimated print time (s). */
  time?: number;
  material: Material;
  /** The user's own material, when one is chosen. */
  ownMaterial?: string;
  nozzle: Nozzle;
  /** The chosen printer: its name is in the time estimate's note, its power and wear count into the cost. */
  printer: PrinterSpec;
  /** Opens the settings at the print costs. */
  onCosts: () => void;
}

/** Print settings that go into the 3MF for Bambu Studio. */
export function PrintPanel({ settings: s, fromCode, onChange, estimate, time, material, ownMaterial, nozzle, printer, onCosts }: Props) {
  const { t, i18n } = useTranslation();
  const costs = useCosts();
  const num = (n: number, digits: number) => n.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const money = (n: number) => `${num(n, 2)} ${costs.currency}`.trim();
  const ownPrice = findOwnMaterial(useOwnMaterials(), ownMaterial)?.pricePerKg;
  const noCosts = hasNoCosts(costs, printer) && ownPrice === undefined;
  // Power and wear need the time; without it only the filament counts.
  const rates = costRates(costs, material, printer, ownPrice);
  const cost = estimate ? printCost(estimate.grams, time ?? 0, time === undefined ? { ...(rates.perKg !== undefined && { perKg: rates.perKg }) } : rates) : undefined;
  const usage = estimate
    ? [
        `≈ ${num(estimate.grams, estimate.grams < 10 ? 1 : 0)} g`,
        `${num(estimate.meters, 1)} m`,
        ...(cost?.total === undefined ? [] : [rates.perKg === undefined ? `${money(cost.total)} + ${t("print.cost.filament")}` : money(cost.total)]),
        ...(time === undefined ? [] : [formatDuration(time)]),
      ].join(" · ")
    : undefined;
  const parts = cost
    ? (["filament", "power", "wear"] as const).flatMap((k) => (cost[k] === undefined ? [] : [`${t(`print.cost.${k}`)} ${money(cost[k])}`]))
    : [];
  const set = <K extends keyof PrintSettings>(key: K, value: PrintSettings[K]) => onChange({ ...s, [key]: value });
  const summary = [
    `${String(s.layer).replace(".", t("print.decimal"))} mm`,
    t("print.wallsN", { count: s.walls }),
    `${s.infill} % ${t(`print.patterns.${s.pattern}`)}`,
    s.support === "off" ? t("print.noSupport") : t(`print.supports.${s.support}`),
  ].join(" · ");

  return (
    <div className="with-help">
      <details className="print-settings" data-testid="print-settings">
        <summary>
          <span className="print-title">{t("print.title")}</span>
          <span className="muted print-summary">{summary}</span>
          {usage && <span className="print-usage" data-testid="filament-usage">{usage}</span>}
        </summary>
        <div className="print-grid">
          <label>
            {t("print.layer")}
            <select value={s.layer} onChange={(e) => set("layer", Number(e.target.value))}>
              {layersFor(nozzle).map((l) => <option key={l} value={l}>{l} mm</option>)}
            </select>
          </label>
          <label>
            {t("print.walls")}
            <NumField integer min={1} max={10} value={s.walls} onChange={(n) => set("walls", n)} />
          </label>
          <label>
            {t("print.infill")}
            <NumField integer min={0} max={100} value={s.infill} onChange={(n) => set("infill", n)} />
          </label>
          <label>
            {t("print.pattern")}
            <select value={s.pattern} onChange={(e) => set("pattern", e.target.value as PrintSettings["pattern"])}>
              {PATTERNS.map((p) => <option key={p} value={p}>{t(`print.patterns.${p}`)}</option>)}
            </select>
          </label>
          <label>
            {t("print.support")}
            <select value={s.support} onChange={(e) => set("support", e.target.value as PrintSettings["support"])}>
              {SUPPORTS.map((p) => <option key={p} value={p}>{t(`print.supports.${p}`)}</option>)}
            </select>
          </label>
          <label>
            {t("print.brim")}
            <select value={s.brim} onChange={(e) => set("brim", e.target.value as PrintSettings["brim"])}>
              {BRIMS.map((p) => <option key={p} value={p}>{t(`print.brims.${p}`)}</option>)}
            </select>
          </label>
        </div>
        <p className="print-costs small" data-testid="print-costs">
          {noCosts ? (
            <span className="muted">{t("print.cost.none")}</span>
          ) : (
            <>
              {parts.length > 0 && <span data-testid="cost-parts">{parts.join(" · ")}</span>}
              {rates.perKg === undefined && <span className="muted" data-testid="cost-no-price">{t("print.cost.noPrice", { material: ownMaterial ?? material })}</span>}
            </>
          )}
          <button type="button" className="link" onClick={onCosts} data-testid="cost-setup">{t(noCosts ? "print.cost.setup" : "print.cost.change")}</button>
        </p>
        <p className="muted small">{t("print.usageHint", { printer: printer.name })}</p>
        <p className="muted small">{fromCode ? t("print.hintCode") : t("print.hintDefault")}</p>
      </details>
      <HelpLink id="export" about={t("print.title")} />
    </div>
  );
}

