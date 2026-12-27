import type { Model3mf } from "@partailor/core";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { fixed } from "../num";
import { Icon } from "./Icon";

/** Which of a 3MF's objects to adapt. */
export function ModelPick({ models, onPick, onClose }: { models: Model3mf[]; onPick: (m: Model3mf) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} className="settings model-pick" onClose={onClose} data-testid="model-pick">
      <div className="settings-head">
        <h2>{t("stl.pick")}</h2>
        <button className="link" onClick={() => ref.current?.close()} aria-label={t("shareLink.close")}><Icon name="x" /></button>
      </div>
      <ul>
        {models.map((m, i) => (
          <li key={i}>
            <button disabled={!!m.tooBig} onClick={() => { ref.current?.close(); onPick(m); }}>
              <strong>{m.name || t("stl.unnamed", { n: i + 1 })}</strong>
              <span className="muted small">{m.tooBig ? t("stl.tooBig") : `${m.size.map((v) => fixed(v, 1)).join(" × ")} mm`}</span>
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
