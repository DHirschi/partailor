import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { shownItems, type Change } from "../changes";
import { Icon } from "./Icon";

/** The entries as a list per update, in the current language. `onArticle` opens the help at the article of an entry. */
export function ChangeList({ changes, onArticle }: { changes: Change[]; onArticle: (id: string) => void }) {
  const { t, i18n } = useTranslation();
  const de = i18n.language.startsWith("de");
  return (
    <>
      {changes.map((c) => (
        <div key={c.id} className="change">
          <p className="muted">{new Date(`${c.id.slice(0, 10)}T12:00:00`).toLocaleDateString(i18n.language, { dateStyle: "long" })}</p>
          <ul>
            {shownItems(de ? c.de : c.en).map(({ text, article }) => (
              <li key={text}>
                {text}
                {article && <> <button type="button" className="link change-more" onClick={() => onArticle(article)} aria-label={`${t("help.more")}: ${text}`}>{t("help.more")}</button></>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Shown once after an update with the entries the user has not seen yet. */
export function WhatsNewDialog({ changes, onClose, onArticle }: { changes: Change[]; onClose: () => void; onArticle: (id: string) => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="settings help" onClose={onClose} data-testid="whats-new">
      <div className="settings-head">
        <h2>{t("whatsNew.title")}</h2>
        <button className="link" onClick={() => ref.current?.close()} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>
      <section>
        <ChangeList changes={changes} onArticle={onArticle} />
        <div className="settings-actions">
          <button className="primary" onClick={() => ref.current?.close()}>{t("whatsNew.ok")}</button>
        </div>
      </section>
    </dialog>
  );
}
