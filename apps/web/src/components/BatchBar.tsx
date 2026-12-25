import { useTranslation } from "react-i18next";
import { Icon } from "./Icon";

export interface BatchState {
  done: number;
  total: number;
  /** The part being made. */
  name: string;
}

/** Names of parts that could not be made, or came out with a problem. */
export interface BatchTrouble {
  failed: string[];
  doubtful: string[];
}

interface Props {
  /** How many parts are picked; undefined when not picking. */
  count: number | undefined;
  batch: BatchState | undefined;
  trouble: BatchTrouble | undefined;
  canExport: boolean;
  /** One of them is open with changes that are not saved. */
  unsaved: boolean;
  /** Picks everything in the list; undefined when that is done. */
  onAll: (() => void) | undefined;
  onExport: (to: "plate" | "zip") => void;
  onCancel: () => void;
  /** Closes the message about trouble. */
  onDismiss: () => void;
}

/** What to do with the parts picked in the library, and how far it is. */
export function BatchBar({ count, batch, trouble, canExport, unsaved, onAll, onExport, onCancel, onDismiss }: Props) {
  const { t } = useTranslation();
  return (
    <div className="batch-bar" data-testid="batch-bar">
      {batch ? (
        <>
          <div className="batch-line">
            <span role="status">{t("batch.making", { n: batch.done + 1, total: batch.total, name: batch.name })}</span>
            <button onClick={onCancel} data-testid="batch-cancel">{t("batch.cancel")}</button>
          </div>
          <progress value={batch.done} max={batch.total} aria-label={t("batch.progress")} />
        </>
      ) : (
        <>
          {trouble && (
            <div className="batch-trouble">
              <div>
                {trouble.failed.length > 0 && <p className="chat-note error" role="alert">{t("batch.failed", { names: trouble.failed.join(", ") })}</p>}
                {trouble.doubtful.length > 0 && <p className="chat-note" role="status">{t("batch.doubtful", { names: trouble.doubtful.join(", ") })}</p>}
              </div>
              <button onClick={onDismiss} aria-label={t("batch.dismiss")}><Icon name="x" size={16} /></button>
            </div>
          )}
          {count !== undefined && (
            <>
              <div className="batch-line">
                <span role="status">{t("batch.count", { count })}</span>
                {onAll && <button className="link small" onClick={onAll}>{t("batch.all")}</button>}
              </div>
              {unsaved && <p className="muted small">{t("batch.unsaved")}</p>}
              <div className="batch-actions">
                <button className="primary" disabled={!count || !canExport} onClick={() => onExport("plate")} data-testid="batch-plate">{t("batch.plate")}</button>
                <button disabled={!count || !canExport} onClick={() => onExport("zip")} data-testid="batch-zip">{t("batch.zip")}</button>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
