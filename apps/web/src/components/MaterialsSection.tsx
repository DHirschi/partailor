import { DENSITY, MATERIALS, MAX_DENSITY, MAX_MATERIAL_NAME, MAX_PRICE_PER_KG, MIN_DENSITY, normalizeOwnMaterial, sameMaterialName, type Material, type OwnMaterial } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCosts } from "../costs";
import { errorText } from "../errorText";
import { deleteMaterial, saveMaterial, useOwnMaterials } from "../materials";
import { toast } from "../toast";
import { RateField } from "./RateField";

export interface MaterialsProps {
  /** Name of the own material in use, if one is. */
  current?: string;
  onUse: (base: Material, own?: string) => void;
  /** Takes the profiles along under the new name. */
  onRename: (from: string, to: string) => Promise<void>;
  /** Opens the form for a new one right away. */
  startNew?: boolean;
}

interface Draft extends Pick<OwnMaterial, "name" | "base" | "density" | "pricePerKg"> {
  /** The name it had when editing started; undefined for a new material. */
  previous?: string;
}

const EMPTY: Draft = { name: "", base: "PLA" };

/** Settings → Materials: the user's own filaments, each with the built-in material it behaves like. */
export function MaterialsSection({ current, onUse, onRename, startNew = false }: MaterialsProps) {
  const { t, i18n } = useTranslation();
  const materials = useOwnMaterials();
  const costs = useCosts();
  const [draft, setDraft] = useState<Draft | undefined>(startNew ? EMPTY : undefined);
  const [error, setError] = useState<string>();
  const inUse = (name: string) => current !== undefined && sameMaterialName(name, current);
  const num = (n: number, digits: number) => n.toLocaleString(i18n.language, { minimumFractionDigits: digits, maximumFractionDigits: 2 });

  const edit = (next: Draft) => {
    setError(undefined);
    setDraft(next);
  };
  const set = (key: "density" | "pricePerKg", v: number | undefined) =>
    setDraft((d) => {
      if (!d) return d;
      const { [key]: _, ...rest } = d;
      return v === undefined ? rest : { ...rest, [key]: v };
    });

  async function save() {
    if (!draft) return;
    const { previous, ...input } = draft;
    const name = input.name.trim();
    if (MATERIALS.some((m) => sameMaterialName(m, name))) return setError(t("materials.builtIn", { name }));
    // Saving replaces the one with the same name, which here would be another one.
    if (materials.some((m) => sameMaterialName(m.name, name) && !(previous !== undefined && sameMaterialName(m.name, previous)))) return setError(t("materials.exists", { name }));
    try {
      const clean = normalizeOwnMaterial(input);
      const using = previous !== undefined && inUse(previous);
      // The profiles first: should the material then not be saved, trying again finishes the rename.
      if (previous !== undefined && previous !== clean.name) await onRename(previous, clean.name);
      const saved = await saveMaterial(clean, previous);
      if (previous === undefined || using) onUse(saved.base, saved.name);
      setDraft(undefined);
      toast(t("materials.saved"));
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove(m: OwnMaterial) {
    if (!window.confirm(t("materials.removeConfirm", { name: m.name }))) return;
    try {
      await deleteMaterial(m.name);
      if (inUse(m.name)) onUse(m.base);
      if (draft?.previous !== undefined && sameMaterialName(draft.previous, m.name)) setDraft(undefined);
      toast(t("materials.removed"));
    } catch (e) {
      toast(errorText(e));
    }
  }

  return (
    <section id="settings-materials" data-testid="materials">
      <h3>{t("materials.title")}</h3>
      <p className="muted">{t("materials.hint")}</p>
      {!draft && (
        <div className="settings-actions">
          <button onClick={() => edit(EMPTY)} data-testid="material-add">{t("materials.add")}</button>
        </div>
      )}

      {draft && (
        <form
          className="printer-form"
          data-testid="material-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="field">
            {t("materials.name")}
            <input type="text" maxLength={MAX_MATERIAL_NAME} value={draft.name} placeholder={t("materials.namePlaceholder")} autoFocus={draft.previous === undefined} onChange={(e) => setDraft({ ...draft, name: e.target.value })} data-testid="material-form-name" />
          </label>
          <label className="field">
            {t("materials.base")}
            <select value={draft.base} onChange={(e) => setDraft({ ...draft, base: e.target.value as Material })} data-testid="material-form-base">
              {MATERIALS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <small className="muted">{t("materials.baseHint")}</small>
          </label>
          <div className="cost-grid">
            <label className="field">
              {t("materials.density")}
              <RateField value={draft.density} min={MIN_DENSITY} max={MAX_DENSITY} placeholder={num(DENSITY[draft.base], 2)} onChange={(n) => set("density", n)} testId="material-form-density" />
            </label>
            <label className="field">
              {t("materials.price")}{costs.currency ? ` (${costs.currency})` : ""}
              <RateField value={draft.pricePerKg} max={MAX_PRICE_PER_KG} placeholder={costs.perKg[draft.base] === undefined ? t("costs.notSet") : num(costs.perKg[draft.base]!, 0)} onChange={(n) => set("pricePerKg", n)} testId="material-form-price" />
            </label>
          </div>
          <p className="muted small">{t("materials.optional", { material: draft.base })}</p>
          {error && <p className="chat-note error" data-testid="material-form-error">{error}</p>}
          <div className="settings-actions">
            <button className="primary" disabled={!draft.name.trim()} data-testid="material-form-save">{t("materials.save")}</button>
            <button type="button" onClick={() => setDraft(undefined)}>{t("materials.cancel")}</button>
          </div>
        </form>
      )}

      <h4>{t("materials.own")}</h4>
      {materials.length === 0 ? (
        <p className="muted">{t("materials.none")}</p>
      ) : (
        <ul className="printer-list" data-testid="material-list">
          {materials.map((m) => (
            <li key={m.name}>
              <span className="printer-info">
                <strong>{m.name}</strong>
                <span className="muted small">
                  {[
                    t("materials.behavesLike", { material: m.base }),
                    ...(m.density === undefined ? [] : [`${num(m.density, 2)} g/cm³`]),
                    ...(m.pricePerKg === undefined ? [] : [t("materials.perKg", { price: `${num(m.pricePerKg, 2)} ${costs.currency}`.trim() })]),
                    ...(inUse(m.name) ? [t("materials.inUse")] : []),
                  ].join(" · ")}
                </span>
              </span>
              <span className="printer-buttons">
                {!inUse(m.name) && <button type="button" onClick={() => onUse(m.base, m.name)}>{t("materials.use")}</button>}
                <button type="button" onClick={() => edit({ previous: m.name, name: m.name, base: m.base, ...(m.density !== undefined && { density: m.density }), ...(m.pricePerKg !== undefined && { pricePerKg: m.pricePerKg }) })}>{t("materials.edit")}</button>
                <button type="button" className="link" onClick={() => void remove(m)}>{t("materials.remove")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
