import { errorText } from "../errorText";
import { DEFAULT_VOLUME, DEFAULT_WATTS, MAX_WATTS, MIN_WATTS, isListedPrinter, isUndescribed, normalizePrinter, MAX_PRINTER_NAME, MAX_SIZE, MIN_SIZE, PRINTER_SPEEDS, printerSpec, type PrinterSpec, type PrinterSpeed } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deletePrinter, savePrinter, useCustomPrinters } from "../printers";
import { toast } from "../toast";
import { NumField } from "./NumField";
import { RateField } from "./RateField";

interface Draft {
  /** The name it had when editing started; undefined for a new printer. */
  previous?: string;
  name: string;
  volume: [number, number, number];
  speed: PrinterSpeed;
  /** Average power while printing (W); empty for the default. */
  watts?: number;
}

/**
 * Settings → Printers: the current printer with its build volume, the user's own printers, and a form to add one
 * or give any printer (also a listed one) its own sizes. The printer itself is chosen in the profile.
 */
/** A listed printer whose own entry changes its sizes or speed, not only its power. */
const ownSizes = (p: PrinterSpec) => {
  if (!isListedPrinter(p.name)) return false;
  const listed = printerSpec(p.name);
  return p.speed !== listed.speed || p.volume.some((v, i) => v !== listed.volume[i]);
};

export function PrintersSection({ printer, onPrinter, onRename }: { printer: string; onPrinter: (name: string) => void; onRename: (from: string, to: string) => Promise<void> }) {
  const { t } = useTranslation();
  const custom = useCustomPrinters();
  const current = printerSpec(printer, custom);
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState<string>();
  const sizes = (p: PrinterSpec) => t("printers.sizes", { w: p.volume[0], d: p.volume[1], h: p.volume[2] });

  const edit = (p: PrinterSpec, isNew = false) => {
    setError(undefined);
    setDraft({ ...(isNew ? {} : { previous: p.name }), name: isNew ? "" : p.name, volume: [...p.volume], speed: p.speed, ...(p.watts !== undefined && { watts: p.watts }) });
  };

  async function save() {
    if (!draft) return;
    try {
      const input = normalizePrinter({ name: draft.name, volume: draft.volume, speed: draft.speed, ...(draft.watts !== undefined && { watts: draft.watts }) });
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

  async function remove(name: string) {
    if (!isListedPrinter(name) && !window.confirm(t("printers.removeConfirm", { name }))) return;
    try {
      await deletePrinter(name);
      toast(t("printers.removed"));
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <section data-testid="printers">
      <h3>{t("printers.title")}</h3>
      <p className="muted">{t("printers.hint")}</p>
      <p data-testid="printer-current">
        {t("printers.current")}: <strong>{current.name}</strong>
        <br />
        <span className="muted">
          {isUndescribed(printer, custom) ? t("printers.defaultSizes") : sizes(current)} · {t(`printers.speedShort.${current.speed}`)} · {current.watts ?? DEFAULT_WATTS} W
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
            <RateField value={draft.watts} min={MIN_WATTS} max={MAX_WATTS} placeholder={String(DEFAULT_WATTS)} onChange={(n) => setDraft((d) => {
              if (!d) return d;
              const { watts: _, ...rest } = d;
              return n === undefined ? rest : { ...rest, watts: n };
            })} testId="printer-form-watts" />
            <small className="muted">{t("printers.wattsHint")}</small>
          </label>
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
                  {ownSizes(p) ? ` · ${t("printers.ownSizes")}` : ""}
                  {p.name === printer ? ` · ${t("printers.inUse")}` : ""}
                </span>
              </span>
              <span className="printer-buttons">
                {p.name !== printer && <button type="button" onClick={() => onPrinter(p.name)}>{t("printers.use")}</button>}
                <button type="button" onClick={() => edit(p)}>{t("printers.edit")}</button>
                <button type="button" className="link" onClick={() => void remove(p.name)}>{t(isListedPrinter(p.name) ? "printers.reset" : "printers.remove")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
