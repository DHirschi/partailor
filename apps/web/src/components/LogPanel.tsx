import { isFitEcho } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { RenderResult } from "../scad/protocol";
import { Icon } from "./Icon";

export function LogPanel({ result }: { result: RenderResult | undefined }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!result) return <footer className="log" />;
  const { errors, warnings } = result;
  // The fit trace for test pieces is for the app, not for the reader.
  const echoes = result.echoes.filter((e) => !isFitEcho(e));
  const log = result.log.filter((l) => !(l.startsWith("ECHO:") && isFitEcho(l.slice(5))));
  const expanded = open || errors.length > 0;

  return (
    <footer className={`log ${errors.length ? "has-errors" : ""}`}>
      <button className="log-head" onClick={() => setOpen((o) => !o)}>
        <strong>{t("log.title")}</strong>
        {errors.length > 0 && <span className="badge badge-error">{t("log.errors", { count: errors.length })}</span>}
        {warnings.length > 0 && <span className="badge badge-warn">{t("log.warnings", { count: warnings.length })}</span>}
        <Icon name="chevronDown" size={14} className={expanded ? "fold-arrow" : "fold-arrow folded"} />
      </button>
      {expanded && (
        <pre data-testid="log">
          {[...errors, ...warnings, ...echoes.map((e) => `ECHO: ${e}`)].join("\n") || log.slice(-20).join("\n")}
        </pre>
      )}
    </footer>
  );
}
