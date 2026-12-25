import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { feedbackUrl } from "../beta";
import { CHANGES } from "../changes";
import { articlesOf, findArticle, GROUPS, THIS_EDITION, type Article, type HelpTarget } from "../help/articles";
import { Figure } from "../help/Figure";
import { searchArticles, type ArticleText } from "../help/parse";
import { APP_NAME, SOURCE_URL, STATIC, SUPPORT_URL } from "../mode";
import { reportUrl } from "../report";
import { Icon } from "./Icon";
import { Markdown } from "./Markdown";
import { ChangeList } from "./WhatsNew";

/** "What's new" is listed and read like an article. */
const NEWS = "news";

type Texts = Record<string, ArticleText>;

/**
 * The help: a list to search on the left, the article on the right; on phones one after the other. `article` opens it
 * there; `onShow` closes it and leads to the place an article is about.
 */
export function HelpDialog({ article, onClose, onShow }: { article?: string | undefined; onClose: () => void; onShow: (target: HelpTarget) => void }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("de") ? "de" : "en";
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(article);
  const [query, setQuery] = useState("");
  const [load, setLoad] = useState<(lang: "en" | "de") => Texts>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    import("../help/texts").then((m) => setLoad(() => m.articleTexts), () => setFailed(true));
  }, []);
  const texts = useMemo(() => load?.(lang), [load, lang]);
  const articles = useMemo(() => articlesOf(), []);
  const found = texts ? searchArticles(query, articles, texts, lang) : [];
  const searching = query.trim() !== "";

  // An opened article starts at its heading, also for the keyboard and screen readers.
  const ready = !!texts;
  useEffect(() => {
    if (!open || !ready) return;
    page.current?.scrollTo({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [open, ready]);
  function back() {
    const id = open;
    setOpen(undefined);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>(`[data-article="${id}"]`)?.focus());
  }

  // Beside the list there is always something to read.
  const shown = open ?? "first-part";
  const row = (id: string, title: string) => (
    <li key={id}>
      <button type="button" className="help-row" data-article={id} data-testid={`help-row-${id}`} aria-current={shown === id ? "true" : undefined} onClick={() => setOpen(id)}>{title}</button>
    </li>
  );
  const rows = (list: Article[]) => <ul>{list.map((a) => row(a.id, texts![a.id]!.title))}</ul>;

  return (
    <dialog ref={ref} className={`settings knowledge${open ? " reading" : ""}`} onClose={onClose} aria-labelledby="help-title" data-testid="help-dialog">
      <div className="settings-head">
        {open && (
          <button className="link help-back" onClick={back} data-testid="help-back"><Icon name="arrowLeft" /> {t("help.back")}</button>
        )}
        <h2 id="help-title">{t("help.title")}</h2>
        <button className="link" onClick={() => ref.current?.close()} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      {failed && <p className="chat-note error help-failed" role="alert">{t("help.failed")}</p>}
      <div className="help-columns">
        <div className="help-list">
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("help.searchPlaceholder")} aria-label={t("help.search")} data-testid="help-search" />
          <p className="sr-only" role="status">{searching && texts ? t("help.results", { count: found.length }) : ""}</p>
          {texts && searching && (found.length ? rows(found) : <p className="muted" data-testid="help-none">{t("help.none", { query: query.trim() })}</p>)}
          {texts && !searching && (
            <>
              {GROUPS.map((g) => (
                <section key={g} aria-labelledby={`help-group-${g}`}>
                  <h3 id={`help-group-${g}`}>{t(`help.groups.${g}`)}</h3>
                  {rows(articles.filter((a) => a.group === g))}
                </section>
              ))}
              <section aria-labelledby="help-group-about" data-testid="help-news">
                <h3 id="help-group-about">{APP_NAME}</h3>
                <ul>{row(NEWS, t("whatsNew.title"))}</ul>
              </section>
            </>
          )}
          <About />
        </div>
        <div className="help-page" ref={page}>
          {shown === NEWS ? (
            <article className="help">
              <h3 ref={heading} tabIndex={-1}>{t("whatsNew.title")}</h3>
              <ChangeList changes={CHANGES.slice(0, 3)} onArticle={setOpen} />
            </article>
          ) : (
            texts?.[shown] && (
              <article data-testid="help-article">
                <h3 ref={heading} tabIndex={-1}>{texts[shown].title}</h3>
                {texts[shown].parts.map((p, i) =>
                  p.type === "figure" ? <Figure key={i} name={p.name} caption={p.caption} /> : p.type === "tip" ? <div key={i} className="help-tip"><Markdown text={p.text} /></div> : <Markdown key={i} text={p.text} />,
                )}
                <ArticleFoot article={findArticle(shown)!} texts={texts} onOpen={setOpen} onShow={onShow} />
              </article>
            )
          )}
        </div>
      </div>
    </dialog>
  );
}

function ArticleFoot({ article, texts, onOpen, onShow }: { article: Article; texts: Texts; onOpen: (id: string) => void; onShow: (target: HelpTarget) => void }) {
  const { t } = useTranslation();
  const see = article.see.filter((id) => texts[id]);
  return (
    <>
      {article.id === "editions" && THIS_EDITION === "online" && (
        <p><a href={`${SOURCE_URL}#install-partailor-server`} target="_blank" rel="noreferrer">{t("help.install")}</a></p>
      )}
      {article.show && <button className="primary" onClick={() => onShow(article.show!)} data-testid="help-show">{t("help.show")}</button>}
      <nav className="help-see" aria-label={t("help.see")}>
        <h4>{t("help.see")}</h4>
        <ul>
          {see.map((id) => (
            <li key={id}><button type="button" className="link" onClick={() => onOpen(id)}>{texts[id]!.title}</button></li>
          ))}
        </ul>
      </nav>
    </>
  );
}

/** Beta, support, ownership and problem reports: below the list. */
function About() {
  const { t } = useTranslation();
  return (
    <div className="help-about small">
      <div data-testid="help-beta">
        <h3>{t("beta.helpTitle")}</h3>
        <p>{t("beta.helpText")}</p>
        <p><a href={feedbackUrl()} target="_blank" rel="noreferrer">{t("beta.feedback")}</a></p>
      </div>
      {SUPPORT_URL && (
        <div data-testid="help-support">
          <h3>{t("support.helpTitle")}</h3>
          <p>{t("support.helpText")}</p>
          <p><a href={SUPPORT_URL} target="_blank" rel="noreferrer">{t("support.open")}</a></p>
        </div>
      )}
      <p data-testid="help-ownership">{t("help.ownership")}</p>
      <p className="muted">{t("help.liability")}</p>
      <p className="muted">
        <a href={reportUrl()} target="_blank" rel="noreferrer" data-testid="report-problem">{t("report.link")}</a>
        {" · "}
        <a href={SOURCE_URL} target="_blank" rel="noreferrer">{t("legal.source")}</a>
      </p>
    </div>
  );
}

export function WelcomeCard({ onHelp, onClose, className = "" }: { onHelp: () => void; onClose: () => void; className?: string }) {
  const { t } = useTranslation();
  const steps = t("help.welcome.steps", { returnObjects: true }) as unknown as string[];
  return (
    <section className={`welcome ${className}`} aria-labelledby={`welcome-title-${className}`} data-testid="welcome">
      <div className="welcome-head">
        <h2 id={`welcome-title-${className}`}>{t("help.welcome.title", { app: APP_NAME })}</h2>
        <button className="link" onClick={onClose} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      <p className="small">{t(`help.welcome.intro.${STATIC ? "online" : "server"}`)}</p>
      <ol className="small">{steps.map((x) => <li key={x}>{x}</li>)}</ol>
      <div className="welcome-actions">
        <button className="primary" onClick={onClose}>{t("help.welcome.go")}</button>
        <button onClick={onHelp}>{t("help.welcome.more")}</button>
      </div>
    </section>
  );
}
