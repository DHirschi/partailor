import { evalCondition, groupParams, type Param, type ScadValue, type Translations } from "@partailor/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { foldKey, readFolded, writeFolded } from "../folds";
import { Icon } from "./Icon";
import { NumField } from "./NumField";
import { plain, screwSize } from "../num";
import { rangeFill } from "./rangeFill";
import { StepButtons } from "./StepButtons";

interface Props {
  params: Param[];
  values: Record<string, ScadValue>;
  onChange: (name: string, value: ScadValue) => void;
  onReset: () => void;
  /** Translations from the code's @i18n block for the UI language. */
  tr?: Translations;
  undo?: { canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void };
}

export function ParamPanel({ params, values, onChange, onReset, tr = {}, undo }: Props) {
  const { t } = useTranslation();
  const key = foldKey(params.map((p) => p.name));
  const [folded, setFolded] = useState(() => readFolded(key));
  useEffect(() => setFolded(readFolded(key)), [key]);
  const toggle = (group: string) => {
    const next = new Set(folded);
    if (!next.delete(group)) next.add(group);
    setFolded(next);
    writeFolded(key, next);
  };
  if (params.length === 0) return <p className="muted">{t("params.none")}</p>;
  const current = Object.fromEntries(params.map((p) => [p.name, values[p.name] ?? p.default]));
  const shown = params.filter((p) => !p.showIf || evalCondition(p.showIf, current));

  return (
    <div className="params">
      <div className="panel-head">
        <h2>{t("params.title")}</h2>
        <div className="panel-head-actions">
          {undo && (
            <>
              <button className="link history-button" onClick={undo.onUndo} disabled={!undo.canUndo} aria-label={t("params.undo")} title={t("params.undo")} data-testid="undo"><Icon name="undo" /></button>
              <button className="link history-button" onClick={undo.onRedo} disabled={!undo.canRedo} aria-label={t("params.redo")} title={t("params.redo")} data-testid="redo"><Icon name="redo" /></button>
            </>
          )}
          <button className="link" onClick={onReset}>{t("params.reset")}</button>
        </div>
      </div>
      {[...groupParams(shown)].map(([group, list]) => (
        <fieldset key={group} className={folded.has(group) ? "folded" : ""}>
          <legend>
            <button type="button" className="group-toggle" aria-expanded={!folded.has(group)} onClick={() => toggle(group)} data-testid={`group-${group}`}>
              <Icon name="chevronDown" size={14} className="fold-arrow" />
              {tr[group] ?? group}
            </button>
          </legend>
          {!folded.has(group) &&
            list.map((p) => <ParamField key={p.name} param={p} tr={tr} value={values[p.name] ?? p.default} onChange={(v) => onChange(p.name, v)} />)}
        </fieldset>
      ))}
    </div>
  );
}

function humanize(name: string) {
  const s = name.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function ParamField({ param, value, onChange, tr }: { param: Param; value: ScadValue; onChange: (v: ScadValue) => void; tr: Translations }) {
  const id = `param-${param.name}`;
  const { t } = useTranslation();
  const [tip, setTip] = useState(false);
  const text = (
    <label htmlFor={id} title={param.name}>
      {tr[param.name] ?? humanize(param.name)}
      {param.description && <small>{tr[param.description] ?? param.description}</small>}
    </label>
  );
  const label = param.measure ? (
    <>
      <div className="field-label">
        {text}
        <button
          type="button"
          className={`link measure-toggle${tip ? " active" : ""}`}
          aria-expanded={tip}
          aria-label={t("params.measure")}
          title={t("params.measure")}
          onClick={() => setTip(!tip)}
          data-testid={`measure-${param.name}`}
        >
          <Icon name="info" />
        </button>
      </div>
      {tip && <p className="measure-tip">{tr[param.measure] ?? param.measure}</p>}
    </>
  ) : (
    text
  );

  switch (param.type) {
    case "boolean":
      return (
        <div className="field field-inline">
          <input id={id} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          {label}
        </div>
      );
    case "enum":
      return (
        <div className="field">
          {label}
          <select
            id={id}
            value={String(value)}
            onChange={(e) => {
              const opt = param.options.find((o) => String(o.value) === e.target.value);
              if (opt) onChange(opt.value);
            }}
          >
            {param.options.map((o) => (
              <option key={String(o.value)} value={String(o.value)}>{tr[o.label] ?? screwSize(o.label)}</option>
            ))}
          </select>
        </div>
      );
    case "string":
      return (
        <div className="field">
          {label}
          <input id={id} type="text" value={String(value)} maxLength={param.maxLength} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    case "number":
      return (
        <div className="field">
          {label}
          <NumberInput id={id} label={tr[param.name] ?? humanize(param.name)} value={Number(value)} min={param.min} max={param.max} step={param.step} onChange={onChange} />
        </div>
      );
    case "vector": {
      const vec = Array.isArray(value) ? value : param.default;
      return (
        <div className="field">
          {label}
          <div className="vector">
            {vec.map((n, i) => (
              <NumField
                key={i}
                value={n}
                onChange={(v) => {
                  const next = [...vec];
                  next[i] = v;
                  onChange(next);
                }}
              />
            ))}
          </div>
        </div>
      );
    }
  }
}

function NumberInput(props: { id: string; label: string; value: number; min?: number; max?: number; step?: number; onChange: (v: number) => void }) {
  const { id, label, value, min, max, step, onChange } = props;
  const { t } = useTranslation();
  const hasRange = min !== undefined && max !== undefined;
  const set = (raw: string) => {
    const n = Number(raw);
    if (raw !== "" && Number.isFinite(n)) onChange(n);
  };
  const unusual = hasRange && (value < min || value > max);
  return (
    <>
    <div className="number">
      {hasRange && <input type="range" aria-label={label} style={rangeFill(value, min, max)} value={value} min={min} max={max} step={step ?? "any"} onChange={(e) => set(e.target.value)} />}
      {/* The slider keeps to the range; typed values may go beyond it on purpose. */}
      <NumField id={id} value={value} onChange={onChange} />
      {/* The buttons keep to the slider's range, like the slider. */}
      <StepButtons value={value} step={step} min={min} max={max} onChange={onChange} label={label} />
    </div>
    {unusual && <p className="range-hint" data-testid={`${id}-range`}>{t("params.usual", { min: plain(min), max: plain(max) })}</p>}
    </>
  );
}
