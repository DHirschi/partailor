import { plain } from "../num";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteApiKey, deleteOpenAI, saveDesignConfig, saveProvider, type Provider, type Settings } from "../design/api";
import { modelName } from "./ChatEntries";
import { CHAT_SERVICES, OTHER } from "../design/services";

export type Mode = "api" | "manual";

interface Props {
  settings: Settings;
  onSettings: (s: Settings) => void;
  mode: Mode;
  /** A conversation keeps the way it started. */
  locked: boolean;
  onMode: (m: Mode) => void;
  /** Copy mode: which AI chat the prompt goes to. */
  service: string;
  onService: (id: string) => void;
  /** Opens the setup form for a provider. */
  onSetup: (p: Provider) => void;
}

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Under the chat: how it runs (API or copy mode), model and effort, and where the API key comes from. */
export function ChatConfig({ settings, onSettings, mode, locked, onMode, service, onService, onSetup }: Props) {
  const { t } = useTranslation();
  const provider = settings.provider ?? "anthropic";
  const openai = settings.openai ?? undefined;
  const ready = { anthropic: settings.anthropicConfigured ?? settings.apiKeySource !== null, openai: !!openai };
  return (
    <>
    <div className="chat-config">
      <label>
        {t("manual.mode")}
        <select value={mode} disabled={locked} title={locked ? t("manual.modeLocked") : undefined} onChange={(e) => onMode(e.target.value as Mode)}>
          <option value="api">{t("manual.modeApi")}</option>
          <option value="manual">{t("manual.modeManual")}</option>
        </select>
      </label>
      {mode === "manual" && (
        <label>
          {t("manual.service")}
          <select value={service} onChange={(e) => onService(e.target.value)} data-testid="chat-service">
            {CHAT_SERVICES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
            <option value={OTHER}>{t("manual.serviceOther")}</option>
          </select>
        </label>
      )}
      {mode === "api" && (
        <label>
          {t("ai.label")}
          <select
            value={provider}
            disabled={locked}
            title={locked ? t("manual.modeLocked") : undefined}
            data-testid="ai-provider"
            onChange={(e) => {
              const p = e.target.value as Provider;
              if (ready[p]) void saveProvider(p).then(onSettings);
              else onSetup(p);
            }}
          >
            <option value="anthropic">Claude</option>
            <option value="openai">{openai ? host(openai.baseUrl) : t("ai.provider.openai")}</option>
          </select>
        </label>
      )}
      {mode === "api" && provider === "openai" && openai && (
        <label>
          {t("chat.model")}
          <button className="link model-change" onClick={() => onSetup("openai")} data-testid="ai-change">
            {openai.model} · {t("ai.change")}
          </button>
        </label>
      )}
      {mode === "api" && provider === "anthropic" && (
        <>
          <label>
            {t("chat.model")}
            <select value={settings.model} onChange={(e) => void saveDesignConfig({ model: e.target.value }).then(onSettings)}>
              {settings.models.map((m) => (
                <option key={m} value={m}>{modelName(m)} – {t(`chat.modelHint.${m}`, { defaultValue: "" })}</option>
              ))}
            </select>
          </label>
          <label>
            {t("chat.effort")}
            <select value={settings.effort} onChange={(e) => void saveDesignConfig({ effort: e.target.value }).then(onSettings)}>
              {settings.efforts.map((x) => (
                <option key={x} value={x}>{t(`chat.efforts.${x}`, { defaultValue: x })}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {mode === "api" && provider === "anthropic" && <DailyLimit settings={settings} onSettings={onSettings} />}
      {mode === "api" && (provider === "anthropic" || openai?.vision) && (
        <label className="check chat-previews" title={t("ai.previewsHint")}>
          <input
            type="checkbox"
            checked={settings.previews !== false}
            data-testid="ai-previews"
            onChange={(e) => void saveDesignConfig({ previews: e.target.checked }).then(onSettings)}
          />
          {t("ai.previews")}
        </label>
      )}
    </div>
    <div className="chat-footer muted">
      {mode === "manual" ? (
        t("manual.footer")
      ) : provider === "openai" && openai ? (
        <>
          {t("ai.connected", { host: host(openai.baseUrl) })}
          {!openai.vision && <> · {t("ai.noVision")}</>}
          <button className="link" onClick={() => deleteOpenAI().then(onSettings)}>{t("ai.remove")}</button>
        </>
      ) : (
        <>
          {t(`chat.keySource.${settings.apiKeySource}`)}
          {(settings.apiKeySource === "settings" || settings.apiKeySource === "browser") && (
            <button className="link" onClick={() => deleteApiKey().then(onSettings)}>{t("chat.removeKey")}</button>
          )}
        </>
      )}
    </div>
    </>
  );
}

/** Warning amount per day for Claude: past it, Partailor asks before each further request. */
function DailyLimit({ settings, onSettings }: { settings: Settings; onSettings: (s: Settings) => void }) {
  const { t } = useTranslation();
  const [value, setValue] = useState(settings.dailyWarnUsd ? plain(settings.dailyWarnUsd) : "");
  const [error, setError] = useState(false);
  const save = () => {
    const clean = value.trim();
    if (clean === (settings.dailyWarnUsd ? plain(settings.dailyWarnUsd) : "")) return;
    saveDesignConfig({ dailyWarnUsd: clean === "" ? null : clean }).then(
      (s) => {
        setError(false);
        onSettings(s);
        setValue(s.dailyWarnUsd ? plain(s.dailyWarnUsd) : "");
      },
      () => setError(true),
    );
  };
  return (
    <label className="chat-limit" title={t("ai.limitHint")}>
      {t("ai.limit")}
      <span className="chat-limit-input">
        $
        <input
          type="text"
          inputMode="decimal"
          placeholder={t("ai.limitNone")}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          aria-invalid={error}
          data-testid="ai-daily-limit"
        />
      </span>
    </label>
  );
}
