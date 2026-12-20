import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { type Change } from "../changes";
import { Icon } from "./Icon";

/** The entries as a list per update, in the current language. */
export function ChangeList({ changes }: { changes: Change[] }) {
  const { i18n } = useTranslation();
  const de = i18n.language.startsWith("de");
  return (
    <>
      {changes.map((c) => (
        <div key={c.id} className="change">
          <p className="muted">{new Date(`${c.id.slice(0, 10)}T12:00:00`).toLocaleDateString(i18n.language, { dateStyle: "long" })}</p>
          <ul>{(de ? c.de : c.en).map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      ))}
    </>
  );
}

/** Shown once after an update with the entries the user has not seen yet. */
export function WhatsNewDialog({ changes, onClose }: { changes: Change[]; onClose: () => void }) {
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
        <ChangeList changes={changes} />
        <div className="settings-actions">
          <button className="primary" onClick={() => ref.current?.close()}>{t("whatsNew.ok")}</button>
        </div>
      </section>
    </dialog>
  );
}
