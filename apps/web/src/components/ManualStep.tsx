import { useTranslation } from "react-i18next";
import type { ManualState } from "../design/chat";

interface Props {
  manual: ManualState;
  /** The chosen chat has a link to open (not for "other chat"). */
  canOpen: boolean;
  copied?: "ok" | "failed";
  /** Copies the prompt; `open` also opens the chosen chat. */
  onCopy: (open: boolean) => void;
  answer: string;
  onAnswer: (answer: string) => void;
  onCancel: () => void;
  onTake: () => void;
}

/** Copy mode, while a prompt waits: copy it into the AI chat, then paste the answer back. */
export function ManualStep({ manual, canOpen, copied, onCopy, answer, onAnswer, onCancel, onTake }: Props) {
  const { t } = useTranslation();
  return (
    <div className="manual-step" data-testid="manual-step">
      <p className="manual-label">1. {t(manual.started ? "manual.copyMore" : "manual.copyFirst")}</p>
      <div className="chat-actions">
        {manual.started || !canOpen ? (
          <button className="primary" onClick={() => onCopy(false)}>{t("manual.copy")}</button>
        ) : (
          <>
            <button className="primary" onClick={() => onCopy(true)}>{t("manual.copyOpen")}</button>
            <button onClick={() => onCopy(false)}>{t("manual.copy")}</button>
          </>
        )}
        {copied === "ok" && <span className="muted">✓ {t("manual.copied")}</span>}
      </div>
      {copied === "failed" && <p className="chat-note error">{t("manual.copyFailed")}</p>}
      <details open={copied === "failed"}>
        <summary className="muted">{t("manual.showPrompt")}</summary>
        <textarea readOnly rows={6} value={manual.prompt ?? ""} onFocus={(e) => e.currentTarget.select()} />
      </details>
      {manual.photos && manual.photos.length > 0 && (
        <div className="manual-photos">
          <p className="muted">{t("manual.attachPhotos", { count: manual.photos.length })}</p>
          <div className="compose-photos">
            {manual.photos.map((src, i) => (
              <a key={i} href={src} download={`partailor-photo-${i + 1}.jpg`} className="compose-photo" title={t("manual.savePhoto")}>
                <img src={src} alt="" />
              </a>
            ))}
          </div>
        </div>
      )}
      <p className="manual-label">2. {t("manual.pasteStep")}</p>
      <textarea rows={5} placeholder={t("manual.pastePlaceholder")} value={answer} onChange={(e) => onAnswer(e.target.value)} data-testid="manual-answer" />
      <div className="chat-actions">
        <button className="link" onClick={onCancel}>{t("manual.cancel")}</button>
        <button className="primary" disabled={!answer.trim()} onClick={onTake}>{t("manual.take")}</button>
      </div>
    </div>
  );
}
