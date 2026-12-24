import { useTranslation } from "react-i18next";
import type { Entry } from "../design/chat";
import { STATIC } from "../mode";
import { Markdown } from "./Markdown";
import { fixed, plain } from "../num";

/** Errors whose server-side explanation does not fit Partailor Online. */
const ONLINE_ERRORS = new Set(["connection", "lost", "internal", "network"]);
/** Errors where sending the same message again may work. */
const RETRYABLE = new Set(["rate_limit", "overloaded", "server", "connection", "api", "no_reply", "network", "lost", "aborted", "max_tokens", "internal"]);

/** "claude-sonnet-5-5" → "Sonnet 5.5" */
export function modelName(id: string): string {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id);
  if (!m) return id;
  return `${m[1]![0]!.toUpperCase()}${m[1]!.slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

/** The conversation: requests with measurements and photos, answers with render checks, errors and cost. */
export function ChatEntries({ entries, canRetry, onRetry }: { entries: Entry[]; canRetry: boolean; onRetry: () => void }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      {entries.map((e, i) =>
        e.role === "user" ? (
          <div key={i} className="bubble user">
            {e.photos && (
              <div className="bubble-photos">
                {e.photos.map((src, j) => <img key={j} src={src} alt="" />)}
              </div>
            )}
            {e.text}
            {e.measurements && (
              <ul className="chat-measurements">
                {e.measurements.map((m, j) => <li key={j}>{m.label}: {plain(m.value)} mm</li>)}
              </ul>
            )}
          </div>
        ) : (
          <div key={i} className="bubble assistant" data-testid="assistant">
            {e.renders.length > 0 && (
              <div className="renders">
                {e.renders.map((r) => (
                  <span key={r.attempt} className={`chip ${r.ok ? "chip-ok" : "chip-error"}`} title={r.errors.join("\n")}>
                    {r.ok ? "✓" : "✕"} {t("chat.render", { n: r.attempt })}
                    {r.size && ` · ${r.size.map((n) => fixed(n, 1)).join(" × ")}`}
                  </span>
                ))}
              </div>
            )}
            {e.text && <div className="bubble-text"><Markdown text={e.text} /></div>}
            {e.pending && <div className="muted typing">{t(STATIC ? "chat.workingOnline" : "chat.working")}</div>}
            {e.error && (
              <div className="chat-note error" data-testid="chat-error">
                {t(`chat.error${STATIC && ONLINE_ERRORS.has(e.error) ? "Online" : ""}.${e.error}`, { defaultValue: t("chat.error.api") })}
                {e.errorDetail && e.error !== "aborted" && <div className="error-detail">{e.errorDetail}</div>}
                {i === entries.length - 1 && canRetry && RETRYABLE.has(e.error) && (
                  <button className="retry" onClick={onRetry}>{t("chat.retry")}</button>
                )}
              </div>
            )}
            {(e.costUsd !== undefined || (e.model && !e.pending)) && (
              <div className="muted cost">
                {e.costUsd !== undefined && `≈ ${new Intl.NumberFormat(i18n.language, { style: "currency", currency: "USD", maximumFractionDigits: 3 }).format(e.costUsd)}`}
                {e.costUsd !== undefined && e.model && " · "}
                {e.model && modelName(e.model)}
              </div>
            )}
          </div>
        ),
      )}
    </>
  );
}
