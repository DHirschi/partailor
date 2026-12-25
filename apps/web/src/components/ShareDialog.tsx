import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { copyText } from "../design/api";
import { MAX_LINK, MAX_QR } from "../share/link";
import { toast } from "../toast";
import { Icon } from "./Icon";

/**
 * Shows a share link with a QR code, "Copy link" and the system share sheet (iPhone). The address itself is not
 * shown: on a screenshot, iOS Photos reads a cut-off address as a link of its own, which then opens broken.
 * Only when copying fails does the whole address appear, wrapped, to select by hand.
 */
export function ShareDialog({ url, title, libraries, onClose }: { url: string; title: string; libraries: string[]; onClose: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const tooLong = url.length > MAX_LINK;
  const svg = useMemo(() => {
    if (tooLong || url.length > MAX_QR) return undefined;
    const qr = qrcode(0, "L");
    qr.addData(url, "Byte");
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  }, [url, tooLong]);

  const [showUrl, setShowUrl] = useState(false);
  const copy = async () => {
    if (await copyText(url, ref.current ?? document.body)) return toast(t("toast.copied"));
    setShowUrl(true);
    toast(t("shareLink.copyFailed"));
  };
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <dialog ref={ref} className="settings share-dialog" onClose={onClose} data-testid="share-dialog">
      <div className="settings-head">
        <h2>{t("shareLink.title")}</h2>
        <button className="link" onClick={() => ref.current?.close()} aria-label={t("shareLink.close")}><Icon name="x" /></button>
      </div>
      <div className="share-body">
        {libraries.length > 0 && <p className="chat-note" data-testid="share-libs">{t("scadLibs.notInLink", { names: libraries.join(", ") })}</p>}
        {tooLong ? (
          <p className="chat-note error">{t("shareLink.tooLong")}</p>
        ) : (
          <>
            {svg ? (
              <div className="share-qr" data-testid="share-qr" dangerouslySetInnerHTML={{ __html: svg }} />
            ) : (
              <p className="muted small">{t("shareLink.noQr")}</p>
            )}
            {showUrl && <p className="share-url" data-testid="share-url">{url}</p>}
            <div className="share-actions">
              <button className="primary" onClick={() => void copy()} data-testid="share-copy">{t("shareLink.copy")}</button>
              {canShare && (
                <button onClick={() => navigator.share({ title, url }).catch(() => undefined)} data-testid="share-native">{t("shareLink.native")}</button>
              )}
            </div>
            <p className="muted small">{t("shareLink.hint")}</p>
          </>
        )}
      </div>
    </dialog>
  );
}
