import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { CHANGES } from "../changes";
import { APP_NAME, SOURCE_URL, STATIC, SUPPORT_URL } from "../mode";
import { reportUrl } from "../report";
import { ChangeList } from "./WhatsNew";
import { Icon } from "./Icon";
import { feedbackUrl } from "../beta";

const edition = STATIC ? "online" : "server";
/** Sections in order; `ai`, `backup` and `edition` have a text per edition. */
const SECTIONS = ["what", "start", "fits", "calibrate", "ai", "library", "backup", "edition", "tips"] as const;
const PER_EDITION = new Set(["ai", "backup", "edition"]);

export function HelpDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const list = (key: string) => t(key, { returnObjects: true }) as unknown as string[];
  return (
    <dialog ref={ref} className="settings help" onClose={onClose} data-testid="help-dialog">
      <div className="settings-head">
        <h2>{t("help.title", { app: APP_NAME })}</h2>
        <button className="link" onClick={() => ref.current?.close()} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      <section data-testid="help-beta">
        <h3>{t("beta.helpTitle")}</h3>
        <p>{t("beta.helpText")}</p>
        <p>
          <a href={feedbackUrl()} target="_blank" rel="noreferrer">{t("beta.feedback")}</a>
        </p>
      </section>
      {SECTIONS.map((s) => {
        const key = PER_EDITION.has(s) ? `help.${s}.${edition}` : `help.${s}`;
        const items = t(`${key}.items`, { returnObjects: true, defaultValue: [] }) as unknown;
        return (
          <section key={s} data-testid={`help-${s}`}>
            <h3>{t(`${key}.title`, { app: APP_NAME })}</h3>
            {t(`${key}.text`, { app: APP_NAME, defaultValue: "" }) && <p>{t(`${key}.text`, { app: APP_NAME })}</p>}
            {Array.isArray(items) && items.length > 0 &&
              (s === "start" ? (
                <ol>{list(`${key}.items`).map((x) => <li key={x}>{x}</li>)}</ol>
              ) : (
                <ul>{list(`${key}.items`).map((x) => <li key={x}>{x}</li>)}</ul>
              ))}
            {s === "edition" && STATIC && (
              <p>
                <a href={`${SOURCE_URL}#install-partailor-server`} target="_blank" rel="noreferrer">{t("help.edition.online.link")}</a>
              </p>
            )}
          </section>
        );
      })}
      <section data-testid="help-news">
        <h3>{t("whatsNew.title")}</h3>
        <ChangeList changes={CHANGES.slice(0, 3)} />
      </section>
      {SUPPORT_URL && (
        <section data-testid="help-support">
          <h3>{t("support.helpTitle")}</h3>
          <p>{t("support.helpText")}</p>
          <p>
            <a href={SUPPORT_URL} target="_blank" rel="noreferrer">{t("support.open")}</a>
          </p>
        </section>
      )}
      <section>
        <p data-testid="help-ownership">{t("help.ownership")}</p>
        <p className="muted">{t("help.liability")}</p>
        <p className="muted small">
          <a href={reportUrl()} target="_blank" rel="noreferrer" data-testid="report-problem">{t("report.link")}</a>
          {" · "}
          <a href={SOURCE_URL} target="_blank" rel="noreferrer">{t("legal.source")}</a>
        </p>
      </section>
    </dialog>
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
      <p className="small">{t(`help.welcome.intro.${edition}`)}</p>
      <ol className="small">{steps.map((x) => <li key={x}>{x}</li>)}</ol>
      <div className="welcome-actions">
        <button className="primary" onClick={onClose}>{t("help.welcome.go")}</button>
        <button onClick={onHelp}>{t("help.welcome.more")}</button>
      </div>
    </section>
  );
}
