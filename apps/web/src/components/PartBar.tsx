import { useState } from "react";
import { useTranslation } from "react-i18next";

export interface OpenPart {
  id: string;
  name: string;
  /** Version that is loaded or was saved last. */
  n: number;
  /** Fingerprint of code, values and material at that version. */
  saved: string;
}

interface Props {
  part: OpenPart | null;
  dirty: boolean;
  disabled: boolean;
  error?: string;
  /** Both answer whether it was saved; if not, the typed text stays. */
  onSaveVersion: (note: string) => Promise<boolean>;
  onSaveNew: (name: string) => Promise<boolean>;
  onNew: () => void;
}

/** Shows which library part is open and saves new versions or new parts. */
export function PartBar({ part, dirty, disabled, error, onSaveVersion, onSaveNew, onNew }: Props) {
  const { t } = useTranslation();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const showNameForm = !part || naming;

  return (
    <section className="part-bar" data-testid="part-bar">
      <div className="panel-head">
        <h2 title={part?.name}>{part ? part.name : t("part.unsaved")}</h2>
        {part && (
          <span className={`badge ${dirty ? "badge-warn" : "badge-ok"}`} data-testid="part-state">
            v{part.n}
            {dirty ? ` · ${t("part.changed")}` : ` · ${t("part.saved")}`}
          </span>
        )}
      </div>

      {part && !naming && dirty && (
        <form
          className="part-form"
          onSubmit={(e) => {
            e.preventDefault();
            void onSaveVersion(note.trim()).then((ok) => ok && setNote(""));
          }}
        >
          <input placeholder={t("part.notePlaceholder")} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
          <button className="primary" type="submit" disabled={disabled}>
            {t("part.saveVersion", { n: part.n + 1 })}
          </button>
        </form>
      )}

      {showNameForm && (
        <form
          className="part-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            void onSaveNew(name.trim()).then((ok) => {
              if (!ok) return;
              setName("");
              setNaming(false);
            });
          }}
        >
          <input
            placeholder={t("part.namePlaceholder")}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            aria-label={t("part.namePlaceholder")}
          />
          <button className={part ? "" : "primary"} type="submit" disabled={disabled || !name.trim()}>
            {t("part.saveNew")}
          </button>
        </form>
      )}

      <div className="part-actions">
        {part && (
          <button className="link" onClick={() => setNaming((n) => !n)}>
            {naming ? t("part.cancel") : t("part.saveAsNew")}
          </button>
        )}
        {part && (
          <button className="link" disabled={disabled} onClick={onNew}>
            {t("part.new")}
          </button>
        )}
      </div>
      {error && <p className="chat-note error">{error}</p>}
    </section>
  );
}
