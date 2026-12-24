import { useTheme } from "../theme";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { noteRecent, readRecent } from "../recent";
import { TEMPLATES, type Template } from "../templates";
import { Icon } from "./Icon";
import { UNTESTED_TEMPLATES } from "../beta";

/** Starting points for common parts; picking one replaces the editor content. */
export function TemplatePanel({ disabled, onPick, onImportStl }: { disabled: boolean; onPick: (t: Template) => void; onImportStl?: () => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState(readRecent);
  const theme = useTheme();
  const pick = (tpl: Template) => {
    setRecent(noteRecent(tpl.id));
    onPick(tpl);
  };
  const recentTemplates = recent.map((id) => TEMPLATES.find((tpl) => tpl.id === id)).filter((tpl): tpl is Template => !!tpl);
  const card = (tpl: Template, testId: string) => (
    <button key={tpl.id} className="template" disabled={disabled} onClick={() => pick(tpl)} data-testid={testId}>
      {tpl.thumb ? (
        <img className="template-thumb" src={theme === "dark" && tpl.thumbDark ? tpl.thumbDark : tpl.thumb} alt="" loading="lazy" width={313} height={235} />
      ) : (
        <span className="template-icon" aria-hidden>{tpl.icon}</span>
      )}
      <span className="template-name">
        {t(`templates.items.${tpl.id}.name`)}
        {UNTESTED_TEMPLATES.has(tpl.id) && <span className="beta-chip" title={t("beta.untested")}>Beta</span>}
      </span>
      <span className="template-desc muted">{t(`templates.items.${tpl.id}.desc`)}</span>
    </button>
  );
  const words = query.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const shown = TEMPLATES.filter((tpl) => {
    const text = `${t(`templates.items.${tpl.id}.name`)} ${t(`templates.items.${tpl.id}.desc`)} ${t(`templates.items.${tpl.id}.find`)}`.toLocaleLowerCase();
    return words.every((w) => text.includes(w));
  });
  return (
    <div className="templates" data-testid="templates">
      <div className="panel-head">
        <h2>{t("templates.title")}</h2>
      </div>
      <p className="muted templates-hint">{t("templates.hint")}</p>
      {disabled && <p className="chat-note" data-testid="templates-busy">{t("templates.busy")}</p>}
      <input className="search" type="search" placeholder={t("templates.search")} value={query} onChange={(e) => setQuery(e.target.value)} data-testid="template-search" />
      {words.length === 0 && recentTemplates.length > 0 && (
        <section className="template-recent" data-testid="template-recent">
          <h3>{t("templates.recent")}</h3>
          <div className="template-grid">{recentTemplates.map((tpl) => card(tpl, `recent-${tpl.id}`))}</div>
          <h3>{t("templates.all")}</h3>
        </section>
      )}
      {shown.length === 0 && <p className="muted">{t("templates.noMatch")}</p>}
      <div className="template-grid">
        {onImportStl && words.length === 0 && (
          <button className="template template-stl" disabled={disabled} onClick={onImportStl} data-testid="template-stl">
            <span className="template-icon" aria-hidden><Icon name="upload" size={28} /></span>
            <span className="template-name">{t("stl.card")}</span>
            <span className="template-desc muted">{t("stl.cardDesc")}</span>
          </button>
        )}
        {shown.map((tpl) => card(tpl, `template-${tpl.id}`))}
      </div>
    </div>
  );
}
