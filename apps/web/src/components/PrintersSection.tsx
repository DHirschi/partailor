import { errorText } from "../errorText";
import { DEFAULT_LIFE_HOURS, DEFAULT_VOLUME, DEFAULT_WATTS, listedSizes, MAX_LIFE_HOURS, MAX_PRINTER_PRICE, MAX_UPKEEP, MAX_WATTS, MIN_WATTS, isListedPrinter, isUndescribed, normalizePrinter, MAX_PRINTER_NAME, MAX_SIZE, MIN_SIZE, PRINTER_SPEEDS, printerSpec, type PrinterRates, type PrinterSpec, type PrinterSpeed, wearPerHour } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCosts } from "../costs";
import { deletePrinter, savePrinter, useCustomPrinters } from "../printers";
import { toast } from "../toast";
import { NumField } from "./NumField";
import { RateField } from "./RateField";

interface Draft extends PrinterRates {
  /** The name it had when editing started; undefined for a new printer. */
  previous?: string;
  name: string;
  volume: [number, number, number];
  speed: PrinterSpeed;
}

/**
 * Settings → Printers: the current printer with its build volume, the user's own printers, and a form to add one
 * or give any printer (also a listed one) its own sizes. The printer itself is chosen in the profile.
 */
/** A listed printer whose own entry changes its sizes or speed, not only its power or price. */
const ownSizes = (p: PrinterSpec) => {
  if (!isListedPrinter(p.name)) return false;
  const listed = printerSpec(p.name);
  return p.speed !== listed.speed || p.volume.some((v, i) => v !== listed.volume[i]);
};

export function PrintersSection({ printer, onPrinter, onRename }: { printer: string; onPrinter: (name: string) => void; onRename: (from: string, to: string) => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const costs = useCosts();
  const num = (n: number) => n.toLocaleString(i18n.language, { maximumFractionDigits: 4, useGrouping: false }); // as it is typed
  const wear = (p: PrinterRates) => {
    const perHour = wearPerHour(costs, p);
    return perHour === undefined ? undefined : `${perHour.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${costs.currency}`.trim();
  };
  const setRate = (key: keyof PrinterRates) => (n: number | undefined) =>
    setDraft((d) => {
      if (!d) return d;
      const next = { ...d };
      if (n === undefined) delete next[key];
      else next[key] = n;
      return next;
    });
  const custom = useCustomPrinters();
  const current = printerSpec(printer, custom);
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState<string>();
  const sizes = (p: PrinterSpec) => t("printers.sizes", { w: p.volume[0], d: p.volume[1], h: p.volume[2] });

  const edit = (p: PrinterSpec, isNew = false) => {
    setError(undefined);
    setDraft({ ...p, ...(isNew ? {} : { previous: p.name }), volume: [...p.volume] });
  };

  async function save() {
    if (!draft) return;
    try {
      const input = normalizePrinter(draft);
      // The profiles first: should the printer then not be saved, trying again finishes the rename.
      if (draft.previous && draft.previous !== input.name) await onRename(draft.previous, input.name);
      const saved = await savePrinter(input, draft.previous);
      // A new printer, or the current one under a new name, becomes the one in use.
      if (!draft.previous || draft.previous === printer) onPrinter(saved.name);
      setDraft(undefined);
      toast(t("printers.saved"));
    } catch (e) {
      setError(errorText(e));
    }
  }

  /** Deletes an own printer; a listed one goes back to its listed sizes first, then loses its own power and price. */
  async function remove(p: PrinterSpec) {
    const kept = ownSizes(p) ? listedSizes(p) : undefined;
    if (!ownSizes(p) && !window.confirm(t(isListedPrinter(p.name) ? "printers.clearConfirm" : "printers.removeConfirm", { name: p.name }))) return;
    try {
      if (kept) await savePrinter(kept, p.name);
      else await deletePrinter(p.name);
      toast(t(isListedPrinter(p.name) ? "printers.saved" : "printers.removed"));
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <section id="settings-printers" data-testid="printers">
      <h3>{t("printers.title")}</h3>
      <p className="muted">{t("printers.hint")}</p>
      <p data-testid="printer-current">
        {t("printers.current")}: <strong>{current.name}</strong>
        <br />
        <span className="muted">
          {isUndescribed(printer, custom) ? t("printers.defaultSizes") : sizes(current)} · {t(`printers.speedShort.${current.speed}`)} · {current.watts ?? DEFAULT_WATTS} W{wear(current) ? ` · ${t("printers.wear", { amount: wear(current) })}` : ""}
          {ownSizes(current) ? ` · ${t("printers.ownSizes")}` : ""}
        </span>
      </p>
      {!draft && (
        <div className="settings-actions">
          <button onClick={() => edit(current)} data-testid="printer-adjust">{t("printers.adjust")}</button>
          <button onClick={() => edit({ name: "", volume: [...DEFAULT_VOLUME], speed: "fast" }, true)} data-testid="printer-add">{t("printers.add")}</button>
        </div>
      )}

      {draft && (
        <form
          className="printer-form"
          data-testid="printer-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="field">
            {t("printers.name")}
            <input type="text" maxLength={MAX_PRINTER_NAME} value={draft.name} autoFocus={!draft.previous} onChange={(e) => setDraft({ ...draft, name: e.target.value })} data-testid="printer-form-name" />
          </label>
          {isListedPrinter(draft.name.trim()) && <p className="muted small">{t("printers.listedName")}</p>}
          <div className="printer-sizes">
            {(["width", "depth", "height"] as const).map((axis, k) => (
              <label className="field" key={axis}>
                {t(`printers.${axis}`)} (mm)
                <NumField
                  inputMode="decimal"
                  min={MIN_SIZE}
                  max={MAX_SIZE}
                  value={draft.volume[k]!}
                  onChange={(n) => setDraft({ ...draft, volume: draft.volume.map((v, i) => (i === k ? n : v)) as [number, number, number] })}
                  data-testid={`printer-form-${axis}`}
                />
              </label>
            ))}
          </div>
          <label className="field">
            {t("printers.speed")}
            <select value={draft.speed} onChange={(e) => setDraft({ ...draft, speed: e.target.value as PrinterSpeed })} data-testid="printer-form-speed">
              {PRINTER_SPEEDS.map((s) => (
                <option key={s} value={s}>{t(`printers.speeds.${s}`)}</option>
              ))}
            </select>
          </label>
          <label className="field">
            {t("printers.watts")}
            <RateField value={draft.watts} min={MIN_WATTS} max={MAX_WATTS} placeholder={String(DEFAULT_WATTS)} onChange={setRate("watts")} testId="printer-form-watts" />
            <small className="muted">{t("printers.wattsHint")}</small>
          </label>
          <div className="cost-grid">
            <label className="field">
              {t("costs.printerPrice")}{costs.currency ? ` (${costs.currency})` : ""}
              <RateField value={draft.price} max={MAX_PRINTER_PRICE} placeholder={costs.printerPrice === undefined ? t("costs.notSet") : num(costs.printerPrice)} onChange={setRate("price")} testId="printer-form-price" />
            </label>
            <label className="field">
              {t("costs.lifeHours")}
              <RateField value={draft.lifeHours} min={1} max={MAX_LIFE_HOURS} placeholder={num(costs.lifeHours ?? DEFAULT_LIFE_HOURS)} onChange={setRate("lifeHours")} testId="printer-form-life" />
            </label>
            <label className="field">
              {t("costs.upkeep")}
              <RateField value={draft.upkeepPerHour} max={MAX_UPKEEP} placeholder={costs.upkeepPerHour === undefined ? t("costs.notSet") : num(costs.upkeepPerHour)} onChange={setRate("upkeepPerHour")} testId="printer-form-upkeep" />
            </label>
          </div>
          <p className="muted small" data-testid="printer-form-wear">
            {t("printers.costsHint")}{wear(draft) ? ` ${t("costs.wearResult", { amount: wear(draft) })}` : ""}
          </p>
          {error && <p className="chat-note error">{error}</p>}
          <div className="settings-actions">
            <button className="primary" disabled={!draft.name.trim()} data-testid="printer-form-save">{t("printers.save")}</button>
            <button type="button" onClick={() => setDraft(undefined)}>{t("printers.cancel")}</button>
          </div>
        </form>
      )}

      <h4>{t("printers.own")}</h4>
      {custom.length === 0 ? (
        <p className="muted">{t("printers.none")}</p>
      ) : (
        <ul className="printer-list" data-testid="printer-list">
          {custom.map((p) => (
            <li key={p.name}>
              <span className="printer-info">
                <strong>{p.name}</strong>
                <span className="muted small">
                  {sizes(p)} · {t(`printers.speedShort.${p.speed}`)}
                  {p.watts !== undefined ? ` · ${p.watts} W` : ""}
                  {(p.price !== undefined || p.lifeHours !== undefined || p.upkeepPerHour !== undefined) && wear(p) ? ` · ${t("printers.wear", { amount: wear(p) })}` : ""}
                  {ownSizes(p) ? ` · ${t("printers.ownSizes")}` : ""}
                  {p.name === printer ? ` · ${t("printers.inUse")}` : ""}
                </span>
              </span>
              <span className="printer-buttons">
                {p.name !== printer && <button type="button" onClick={() => onPrinter(p.name)}>{t("printers.use")}</button>}
                <button type="button" onClick={() => edit(p)}>{t("printers.edit")}</button>
                <button type="button" className="link" onClick={() => void remove(p)}>{t(ownSizes(p) ? "printers.reset" : isListedPrinter(p.name) ? "printers.clear" : "printers.remove")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
