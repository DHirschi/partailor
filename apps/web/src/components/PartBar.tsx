import type { FitProfile } from "@partailor/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export interface OpenPart {
  id: string;
  name: string;
  /** Version that is loaded or was saved last. */
  n: number;
  /** Fingerprint of code, values and material at that version. */
  saved: string;
  /** The profile that version was made with; missing for parts opened before this was kept. */
  madeWith?: FitProfile;
  /** Shown with the clearances of that time instead of the current ones. */
  asMade?: boolean;
}

interface Props {
  part: OpenPart | null;
  dirty: boolean;
  /** "changed": the clearances differ from the open version's; "asMade": those of that time are in use. */
  clearances?: "changed" | "asMade";
  /** Switches between the current clearances and those of that time; absent when they belong to another profile. */
  onAsMade?: (on: boolean) => void;
  disabled: boolean;
  error?: string;
  /** Both answer whether it was saved; if not, the typed text stays. */
  onSaveVersion: (note: string) => Promise<boolean>;
  onSaveNew: (name: string) => Promise<boolean>;
  onNew: () => void;
}

/** Shows which library part is open and saves new versions or new parts. */
export function PartBar({ part, dirty, clearances, onAsMade, disabled, error, onSaveVersion, onSaveNew, onNew }: Props) {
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

      {part && clearances && (
        <p className="chat-note" data-testid="part-clearances">
          {t(clearances === "changed" ? "part.clearancesChanged" : "part.clearancesAsMade", { n: part.n })}{" "}
          {onAsMade && (
            <button type="button" className="link" disabled={disabled} onClick={() => onAsMade(clearances === "changed")}>
              {t(clearances === "changed" ? "part.useAsMade" : "part.useCurrent")}
            </button>
          )}
        </p>
      )}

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
            {t("part.saveVersion")}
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
