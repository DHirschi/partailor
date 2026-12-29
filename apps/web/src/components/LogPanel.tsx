import { isFitEcho } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RenderResult } from "../scad/protocol";
import { explain } from "../editor/explain";
import type { Problem } from "../editor/problems";
import { Icon } from "./Icon";

/** A file, module or function the code needs is not there: OpenSCAD goes on, and holes or whole pieces are missing. */
export const isMissingCode = (warning: string) => /Can't open (include|library|use) file|Can't open library|Ignoring unknown (module|function)/i.test(warning);

/** `problems` are the errors and warnings of `result`, in that order; those with a line lead to it. */
export function LogPanel({ result, problems, onLine }: { result: RenderResult | undefined; problems: Problem[]; onLine: (line: number) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!result) return <footer className="log" />;
  const { errors, warnings } = result;
  // The fit trace for test pieces is for the app, not for the reader.
  const echoes = result.echoes.filter((e) => !isFitEcho(e));
  const log = result.log.filter((l) => !(l.startsWith("ECHO:") && isFitEcho(l.slice(5))));
  const expanded = open || errors.length > 0 || warnings.some(isMissingCode);

  return (
    <footer className={`log ${errors.length ? "has-errors" : ""}`}>
      <button className="log-head" aria-expanded={expanded} onClick={() => setOpen((o) => !o)}>
        <strong>{t("log.title")}</strong>
        {errors.length > 0 && <span className="badge badge-error">{t("log.errors", { count: errors.length })}</span>}
        {warnings.length > 0 && <span className="badge badge-warn">{t("log.warnings", { count: warnings.length })}</span>}
        <Icon name="chevronDown" size={14} className={expanded ? "fold-arrow" : "fold-arrow folded"} />
      </button>
      {expanded && (
        <pre data-testid="log">
          {problems.map((p, i) => (
            // OpenSCAD's own words stay in the tooltip, for looking them up.
            <div key={i} title={p.text}>
              {p.line === undefined ? explain(p.text, t) : <button type="button" className="log-line" onClick={() => onLine(p.line!)} title={`${t("log.goTo", { line: p.line })}\n${p.text}`}>{explain(p.text, t)}</button>}
            </div>
          ))}
          {echoes.map((e) => `ECHO: ${e}`).join("\n") || (problems.length === 0 && log.slice(-20).join("\n"))}
        </pre>
      )}
    </footer>
  );
}
