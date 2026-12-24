import { useTranslation } from "react-i18next";
import { useState } from "react";
import { SOURCE_URL, STATIC } from "../mode";
import { ONLINE_OPENAI_HOSTS } from "../design/localIds";
import { listOpenAIModels, ProviderError, saveApiKey, saveOpenAI, type Provider, type Settings } from "../design/api";
import { Icon } from "./Icon";

/** Known OpenAI-compatible services and their API address. */
export const OPENAI_SERVICES = [
  { id: "openai", label: "OpenAI (ChatGPT)", baseUrl: "https://api.openai.com/v1", key: true },
  { id: "mistral", label: "Mistral (Le Chat)", baseUrl: "https://api.mistral.ai/v1", key: true },
  { id: "openrouter", label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", key: true },
  { id: "ollama", label: "Ollama", baseUrl: "http://localhost:11434/v1", key: false },
] as const;
const CUSTOM = "custom";
/** Partailor Online can only call services that allow requests from a web page. */
const SERVICES = STATIC ? OPENAI_SERVICES.filter((s) => (ONLINE_OPENAI_HOSTS as readonly string[]).includes(s.baseUrl)) : OPENAI_SERVICES;

const serviceFor = (baseUrl: string) => OPENAI_SERVICES.find((s) => s.baseUrl === baseUrl)?.id ?? CUSTOM;

interface Props {
  onSaved: (s: Settings) => void;
  /** Offers copy mode instead (first setup only). */
  onManual?: () => void;
  /** Closes the form without changes (when it was opened from the chat settings). */
  onCancel?: () => void;
  settings?: Settings;
  initial?: Provider;
}

/** Sets up the AI design: Claude with an Anthropic key, or any OpenAI-compatible API. */
export function ApiKeyForm({ onSaved, onManual, onCancel, settings, initial = "anthropic" }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Provider>(initial);
  return (
    <div className="chat api-key" data-testid="api-key-form">
      <div className="panel-head">
        <h2>{t("chat.title")}</h2>
        {onCancel && <button className="link" onClick={onCancel}>{t("ai.cancel")}</button>}
      </div>
      <div className="segmented" role="tablist">
        {(["anthropic", "openai"] as const).map((p) => (
          <button key={p} role="tab" aria-selected={tab === p} className={tab === p ? "active" : ""} onClick={() => setTab(p)} data-testid={`ai-tab-${p}`}>
            {t(`ai.provider.${p}`)}
          </button>
        ))}
      </div>
      {tab === "anthropic" ? <AnthropicForm onSaved={onSaved} /> : <OpenAIForm onSaved={onSaved} settings={settings} />}
      {onManual && (
        <div className="manual-offer">
          <p>{t("manual.offer")}</p>
          <button onClick={onManual} data-testid="use-manual">{t("manual.offerButton")}</button>
        </div>
      )}
    </div>
  );
}

/** Partailor Online: where the key goes, said plainly next to the field that asks for it. */
function KeyPrivacy() {
  const { t } = useTranslation();
  return (
    <p className="chat-note key-privacy" data-testid="key-privacy">
      {t("chat.keyPrivacyOnline")}{" "}
      <a href={SOURCE_URL} target="_blank" rel="noreferrer">{t("legal.source")}</a>
    </p>
  );
}

function AnthropicForm({ onSaved }: { onSaved: (s: Settings) => void }) {
  const { t } = useTranslation();
  const [key, setKey] = useState("");
  const [error, setError] = useState(false);
  return (
    <>
      <p>{t(STATIC ? "chat.keyIntroOnline" : "chat.keyIntro")}</p>
      {STATIC && <KeyPrivacy />}
      {STATIC && <p className="chat-note key-warning" data-testid="key-warning">{t("chat.keyWarningOnline")}</p>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveApiKey(key).then(onSaved, () => setError(true));
        }}
      >
        <input type="password" autoComplete="off" aria-label={t("ai.key")} placeholder="sk-ant-…" value={key} onChange={(e) => { setKey(e.target.value); setError(false); }} />
        <button className="primary" type="submit" disabled={!key.trim()}>{t("chat.saveKey")}</button>
      </form>
      {error && <p className="chat-note error">{t("chat.keyInvalid")}</p>}
      <p className="muted">{t(STATIC ? "chat.keyHelpOnline" : "chat.keyHelp")}</p>
      <p className="muted small" data-testid="workspace-tip">{t("chat.workspaceTip")}</p>
    </>
  );
}

function OpenAIForm({ onSaved, settings }: { onSaved: (s: Settings) => void; settings?: Settings }) {
  const { t } = useTranslation();
  const stored = settings?.openai ?? undefined;
  const [service, setService] = useState<string>(stored ? serviceFor(stored.baseUrl) : "openai");
  const [baseUrl, setBaseUrl] = useState(stored?.baseUrl ?? OPENAI_SERVICES[0].baseUrl);
  const [key, setKey] = useState("");
  const [model, setModel] = useState(stored?.model ?? "");
  const [vision, setVision] = useState(stored?.vision ?? true);
  const [models, setModels] = useState<string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ProviderError>();
  const keyStored = !!stored?.hasKey && stored.baseUrl === baseUrl.trim().replace(/\/+$/, "");
  const needsKey = OPENAI_SERVICES.find((s) => s.id === service)?.key ?? false;

  const run = async <T,>(work: () => Promise<T>) => {
    setBusy(true);
    setError(undefined);
    try {
      return await work();
    } catch (e) {
      setError(e instanceof ProviderError ? e : new ProviderError("network", ""));
      return undefined;
    } finally {
      setBusy(false);
    }
  };
  const check = () => run(() => listOpenAIModels(baseUrl, key.trim() || undefined)).then((list) => list && setModels(list));
  const save = () =>
    run(() => saveOpenAI({ baseUrl, ...(key.trim() ? { apiKey: key.trim() } : {}), model: model.trim(), vision })).then((s) => s && onSaved(s));

  return (
    <form
      className="openai-form"
      data-testid="openai-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p>{t(STATIC ? "ai.openaiIntroOnline" : "ai.openaiIntro")}</p>
      {STATIC && <KeyPrivacy />}
      {STATIC && <p className="chat-note key-warning">{t("chat.keyWarningOnline")}</p>}
      <label className="field">
        {t("ai.service")}
        <select
          value={service}
          data-testid="openai-service"
          onChange={(e) => {
            setService(e.target.value);
            const preset = OPENAI_SERVICES.find((s) => s.id === e.target.value);
            if (preset) setBaseUrl(preset.baseUrl);
            setModels(undefined);
            setError(undefined);
          }}
        >
          {SERVICES.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
          {!STATIC && <option value={CUSTOM}>{t("ai.serviceOther")}</option>}
        </select>
      </label>
      <label className="field" hidden={STATIC}>
        {t("ai.baseUrl")}
        <input type="url" value={baseUrl} onChange={(e) => { setBaseUrl(e.target.value); setService(serviceFor(e.target.value)); setModels(undefined); }} placeholder="https://…/v1" data-testid="openai-base-url" />
      </label>
      {service === "ollama" && <p className="muted small">{t("ai.ollamaHint")}</p>}
      <label className="field">
        {needsKey ? t("ai.key") : t("ai.keyOptional")}
        <input
          type="password"
          autoComplete="off"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={keyStored ? t("ai.keyStored") : ""}
          data-testid="openai-key"
        />
      </label>
      <div className="openai-check">
        <button type="button" onClick={() => void check()} disabled={busy || !baseUrl.trim()} data-testid="openai-check">{t("ai.check")}</button>
        {models && <span className="muted small" data-testid="openai-found">✓ {t("ai.found", { count: models.length })}</span>}
      </div>
      <label className="field">
        {t("ai.model")}
        <input value={model} onChange={(e) => setModel(e.target.value)} list="openai-models" placeholder={t("ai.modelPlaceholder")} data-testid="openai-model" />
        <datalist id="openai-models">
          {models?.map((m) => <option key={m} value={m} />)}
        </datalist>
      </label>
      <label className="check">
        <input type="checkbox" checked={vision} onChange={(e) => setVision(e.target.checked)} />
        {t("ai.vision")}
      </label>
      {error && (
        <p className="chat-note error" data-testid="openai-error">
          {t(`ai.error.${error.code}`, { defaultValue: t("chat.error.api") })}
          {error.detail && <span className="error-detail">{error.detail}</span>}
        </p>
      )}
      <button className="primary" type="submit" disabled={busy || !baseUrl.trim() || !model.trim()} data-testid="openai-save">{t("ai.save")}</button>
      <p className="muted small">{t("ai.openaiHelp")}</p>
    </form>
  );
}
