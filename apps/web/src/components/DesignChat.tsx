import { splitMesh, type FitProfile, type ScadValue } from "@partailor/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { plain } from "../num";
import { toast } from "../toast";
import { cancelDesign, copyText, getSettings, manualPrompt, startDesign, type Provider, type RenderReport, type Settings } from "../design/api";
import { ApiKeyForm } from "./ApiKeyForm";
import { PhotoMeasure } from "./PhotoMeasure";
import { ChatConfig, type Mode } from "./ChatConfig";
import { ChatEntries } from "./ChatEntries";
import { ManualStep } from "./ManualStep";
import { useChatService } from "../design/services";
import { useFollowJob } from "../design/useFollowJob";
import { STATIC, storageKey } from "../mode";
import { readText, writeText } from "../storage";
import { applyEvent, EMPTY_CHAT, extractScad, looksLikeScad, offeredCode, showRender, takeOffer, type ChatState } from "../design/chat";
import { MAX_PHOTOS, photoDataUrl, preparePhoto, type Photo } from "../design/images";
import { Icon } from "./Icon";

const MODE_KEY = storageKey("designMode");

interface Props {
  profile: FitProfile;
  code: string;
  changedValues: Record<string, ScadValue>;
  /** New code from Claude: replaces the editor content and resets the sliders. */
  onCode: (code: string) => void;
  /** Before the user takes code from an answer: what it replaces can be brought back. */
  onReplace: () => void;
  /** The conversation lives in App so it can be saved with a part version. */
  chat: ChatState;
  setChat: (update: (c: ChatState) => ChatState) => void;
  /** Reports while a turn runs, so App doesn't swap the conversation underneath it. */
  onBusy?: (busy: boolean) => void;
  /** The latest render of the editor code, reported back to the AI chat in copy mode. */
  lastRender?: RenderReport & { code: string };
}

/** ⌘ or Ctrl + Enter sends from the text box (Enter alone starts a new line). */
const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function DesignChat({ profile, code, changedValues, onCode, onReplace, chat, setChat, onBusy, lastRender }: Props) {
  const { t, i18n } = useTranslation();
  /** US dollars in the reader's number format ("0,04 $" in German, "$0.04" in English). */
  const usd = (n?: number) => new Intl.NumberFormat(i18n.language, { style: "currency", currency: "USD" }).format(n ?? 0);
  const { service, setService } = useChatService();
  const [settings, setSettings] = useState<Settings>();
  const [settingsError, setSettingsError] = useState(false);
  /** The AI setup form, opened from the chat settings. */
  const [setup, setSetup] = useState<Provider>();
  const [input, setInput] = useState("");
  const [measurements, setMeasurements] = useState<{ label: string; value: string }[]>([]);
  const [buildOnCurrent, setBuildOnCurrent] = useState(true);
  const [sending, setSending] = useState(false);
  const [preferredMode, setPreferredMode] = useState<Mode | null>(() => readText(MODE_KEY) as Mode | null);
  const [answer, setAnswer] = useState("");
  const [copied, setCopied] = useState<"ok" | "failed">();
  const [manualError, setManualError] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  /** Copy mode: paste field opened without a prompt (the user answered the questions in the AI chat directly). */
  const [pasteOpen, setPasteOpen] = useState(false);
  const [photoError, setPhotoError] = useState(false);
  /** Index of the photo being measured on. */
  const [measuring, setMeasuring] = useState<number>();
  const fileRef = useRef<HTMLInputElement>(null);
  /** Photos of the last sent message, for "send again" (the chat keeps only thumbnails). */
  const sentPhotos = useRef<Photo[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const jobId = chat.job?.id;
  // A turn is running while the conversation has a job (it survives reloads and remounts).
  const busy = sending || !!jobId;

  useEffect(() => onBusy?.(busy), [busy, onBusy]);

  useFollowJob(chat.job, setChat, onCode);
  useEffect(() => {
    getSettings().then(setSettings, () => setSettingsError(true));
  }, []);
  // After a priced answer, today's total has grown.
  const totalCost = chat.totalCostUsd;
  useEffect(() => {
    if (totalCost > 0) getSettings().then(setSettings, () => {});
  }, [totalCost]);
  // Show how code taken from an answer rendered, on that answer.
  const awaitsRender = chat.entries.some((e) => e.role === "assistant" && e.awaitRender);
  useEffect(() => {
    if (lastRender && awaitsRender) setChat((c) => showRender(c, lastRender));
  }, [lastRender, awaitsRender, setChat]);
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [chat.entries]);

  if (settingsError) return <p className="chat-note error">{t("chat.serverMissing")}</p>;
  if (!settings) return null;
  // A conversation keeps the way it started; a new one uses the preferred way.
  const mode: Mode | null = chat.entries.length > 0 ? (chat.manual ? "manual" : "api") : preferredMode === "manual" ? "manual" : settings.apiKeyConfigured ? "api" : null;
  const chooseMode = (m: Mode) => {
    writeText(MODE_KEY, m);
    setPreferredMode(m);
  };
  if (setup) {
    return (
      <ApiKeyForm
        initial={setup}
        settings={settings}
        onSaved={(s) => { chooseMode("api"); setSettings(s); setSetup(undefined); }}
        onCancel={() => setSetup(undefined)}
      />
    );
  }
  if (mode === null || (mode === "api" && !settings.apiKeyConfigured)) {
    return <ApiKeyForm settings={settings} initial={settings.provider ?? "anthropic"} onSaved={(s) => { chooseMode("api"); setSettings(s); }} onManual={() => chooseMode("manual")} />;
  }

  const manual = mode === "manual";
  /** Without an imported mesh, as the chat sees the code. */
  const ownCode = splitMesh(code).code;
  const isNew = manual ? chat.entries.length === 0 : chat.history.length === 0;
  const waiting = !!chat.manual?.prompt;

  function measured() {
    return measurements
      .map((m) => ({ label: m.label.trim(), value: Number(m.value.replace(",", ".")) }))
      .filter((m) => m.label && Number.isFinite(m.value) && m.value > 0);
  }

  /** Copy mode: builds the prompt for the AI chat; the answer is pasted back afterwards. */
  async function prepareManual(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || sending) return;
    const ms = textOverride ? [] : measured();
    const pics = textOverride ? [] : photos;
    const m = chat.manual ?? { started: false };
    // The AI chat already knows the code it wrote; send the editor's code only when it is new to the conversation.
    const withCode = isNew ? buildOnCurrent : chat.hasPart !== false && (!m.started || code !== m.lastCode);
    const report = lastRender && m.lastCode && lastRender.code === m.lastCode ? lastRender : undefined;
    setSending(true);
    setManualError(false);
    try {
      const prompt = await manualPrompt({
        first: !m.started,
        message: text,
        ...(ms.length ? { measurements: ms } : {}),
        profile,
        ...(withCode ? { currentCode: code } : {}),
        ...(chat.hasPart !== false && Object.keys(changedValues).length ? { changedValues } : {}),
        ...(pics.length ? { photosAttached: pics.length } : {}),
        ...(report ? { renderReport: { ok: report.ok, errors: report.errors, warnings: report.warnings, ...(report.size ? { size: report.size } : {}) } } : {}),
      });
      if (!textOverride) {
        setInput("");
        setMeasurements([]);
        setPhotos([]);
      }
      setCopied(undefined);
      setAnswer("");
      setChat((c) => ({
        ...c,
        ...(isNew ? { hasPart: buildOnCurrent } : {}),
        manual: { ...m, prompt, ...(pics.length ? { photos: pics.map(photoDataUrl) } : {}) },
        entries: [...c.entries, { role: "user", text, ...(ms.length ? { measurements: ms } : {}), ...(pics.length ? { photos: pics.map((p) => p.thumb) } : {}) }],
      }));
    } catch {
      setManualError(true);
    } finally {
      setSending(false);
    }
  }

  function copyPrompt(open: boolean) {
    const prompt = chat.manual?.prompt;
    if (!prompt) return;
    void copyText(prompt).then((ok) => {
      setCopied(ok ? "ok" : "failed");
      if (ok) toast(t("toast.copied"));
    });
    if (open && service.url) window.open(service.url, "_blank", "noopener");
  }

  /** Takes the answer from the AI chat: from the paste field, or from the message field when pasted there. */
  function takeAnswer(raw = answer) {
    const { code: next, text } = extractScad(raw);
    if (!next && !text) return;
    if (!next && looksLikeScad(text)) toast(t("manual.noCode"));
    setAnswer("");
    setPasteOpen(false);
    setChat((c) => ({
      ...c,
      ...(next ? { hasPart: true } : {}),
      manual: { started: true, ...(next ? { lastCode: next } : c.manual?.lastCode ? { lastCode: c.manual.lastCode } : {}) },
      entries: [...c.entries, { role: "assistant", text, renders: [], ...(next ? { awaitRender: true } : {}) }],
    }));
    if (next) onCode(next);
  }

  /** Takes the code an answer only shows in its text. */
  function takeCode(index: number, next: string) {
    onReplace();
    setChat((c) => takeOffer(c, index));
    onCode(next);
  }

  function cancelManual() {
    // Drop the prompt and the message it was for; nothing reached the AI chat from Partailor's side.
    setChat((c) => {
      const entries = [...c.entries];
      if (entries[entries.length - 1]?.role === "user") entries.pop();
      const { prompt: _p, photos: _ph, ...rest } = c.manual!;
      return { ...c, manual: rest, entries };
    });
  }

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    setPhotoError(false);
    const picked = [...files].filter((f) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)).slice(0, MAX_PHOTOS - photos.length);
    const ready: Photo[] = [];
    for (const f of picked) {
      try {
        ready.push(await preparePhoto(f));
      } catch {
        setPhotoError(true);
      }
    }
    setPhotos((ps) => [...ps, ...ready].slice(0, MAX_PHOTOS));
    if (fileRef.current) fileRef.current.value = "";
  }

  /** Sends the message of a failed turn again. */
  function retryLast() {
    const user = chat.entries[chat.entries.length - 2];
    if (user?.role !== "user") return;
    // The photos themselves are gone after a reload: back into the message field, to attach them again.
    if (user.photos?.length && !sentPhotos.current.length) {
      setChat((c) => ({ ...c, entries: c.entries.slice(0, -2) }));
      setInput(user.text);
      setMeasurements((user.measurements ?? []).map((m) => ({ label: m.label, value: plain(m.value) })));
      toast(t("chat.photosAgain"));
      return;
    }
    void send({ text: user.text, measurements: user.measurements ?? [] });
  }

  const lastEntry = chat.entries[chat.entries.length - 1];
  // Claude's answer pasted into the message field (it contains the code block): offer to take it as the answer.
  const pastedAnswer = manual && !waiting && extractScad(input).code !== undefined;
  const failedRender = manual && !waiting && lastEntry?.role === "assistant" && lastEntry.renders.some((r) => !r.ok || r.errors.length > 0);

  async function send(retry?: { text: string; measurements: { label: string; value: number }[] }) {
    const text = (retry?.text ?? input).trim();
    if (!text || busy) return;
    const ms = retry ? retry.measurements : measured();
    const pics = retry ? sentPhotos.current : photos;
    // After Claude only asked questions, the editor still holds an unrelated part: don't send it along.
    const withCode = isNew ? buildOnCurrent : chat.hasPart !== false;

    const before = chat.entries;
    if (!retry) setInput("");
    setPhotoError(false);
    setSending(true);
    setChat((c) => ({
      ...c,
      ...(isNew ? { hasPart: buildOnCurrent } : {}),
      entries: [
        // A retry replaces the failed attempt (the server kept no trace of it).
        ...(retry ? c.entries.slice(0, -2) : c.entries),
        { role: "user", text, ...(ms.length ? { measurements: ms } : {}), ...(pics.length ? { photos: pics.map((p) => p.thumb) } : {}) },
        { role: "assistant", text: "", renders: [], pending: true },
      ],
    }));
    try {
      const request = {
        history: chat.history,
        message: text,
        ...(ms.length ? { measurements: ms } : {}),
        profile,
        ...(withCode ? { currentCode: code } : {}),
        ...(withCode && Object.keys(changedValues).length ? { changedValues } : {}),
        ...(pics.length ? { images: pics.map((p) => ({ mediaType: p.mediaType, data: p.data })) } : {}),
      };
      let started = await startDesign(request);
      // Past the daily warning amount: go on only with the user's go-ahead, else take the message back.
      if ("error" in started && started.error === "over_daily_limit") {
        if (!window.confirm(t("chat.overLimit", { spent: usd(started.spentTodayUsd), limit: usd(started.dailyWarnUsd) }))) {
          setChat((c) => ({ ...c, entries: before }));
          if (!retry) setInput(text);
          return;
        }
        started = await startDesign({ ...request, overLimitOk: true });
      }
      if ("jobId" in started) {
        setChat((c) => ({ ...c, job: { id: started.jobId, seen: 0 } }));
        sentPhotos.current = pics;
        if (!retry) {
          setMeasurements([]);
          setPhotos([]);
        }
      } else {
        setChat((c) => applyEvent(c, { type: "error", code: started.error, message: "" }));
      }
    } catch (e) {
      // On the server a failed start means it was unreachable; online the turn runs here, so show what broke.
      if (STATIC) console.error(e);
      setChat((c) => applyEvent(c, STATIC ? { type: "error", code: "internal", message: e instanceof Error ? e.message : String(e) } : { type: "error", code: "network", message: "" }));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="chat" data-testid="chat">
      <div className="panel-head">
        <h2>{t("chat.title")}</h2>
        <div className="chat-head-actions">
          {(chat.totalCostUsd > 0 || (settings.spentTodayUsd ?? 0) > 0) && (
            <span className="muted chat-cost" data-testid="chat-cost" title={t("chat.costTitle")}>
              {chat.totalCostUsd > 0 && t("chat.costChat", { usd: usd(chat.totalCostUsd) })}
              {chat.totalCostUsd > 0 && (settings.spentTodayUsd ?? 0) > 0 && " · "}
              {(settings.spentTodayUsd ?? 0) > 0 && t("chat.costToday", { usd: usd(settings.spentTodayUsd) })}
            </span>
          )}
          <button className="link" disabled={busy || chat.entries.length === 0} onClick={() => setChat(() => EMPTY_CHAT)}>
            {t("chat.newPart")}
          </button>
        </div>
      </div>

      <div className="chat-list" ref={listRef}>
        {chat.entries.length === 0 && <p className="muted chat-hint">{t("chat.hint")}</p>}
        <ChatEntries entries={chat.entries} canRetry={!busy} onRetry={retryLast} offered={(i) => (busy ? undefined : offeredCode(chat, i, ownCode))} onTake={takeCode} />
      </div>

      <div className="chat-compose">
        {manual && waiting ? (
          <ManualStep manual={chat.manual!} canOpen={!!service.url} copied={copied} onCopy={copyPrompt} answer={answer} onAnswer={setAnswer} onCancel={cancelManual} onTake={() => takeAnswer()} />
        ) : (
          <>
          {manual && chat.manual?.started && (
            pasteOpen ? (
              <div className="manual-step" data-testid="paste-only">
                <p className="manual-label">{t("manual.pasteOnly")}</p>
                <textarea rows={5} placeholder={t("manual.pastePlaceholder")} value={answer} onChange={(e) => setAnswer(e.target.value)} />
                <div className="chat-actions">
                  <button className="link" onClick={() => { setPasteOpen(false); setAnswer(""); }}>{t("manual.cancel")}</button>
                  <button className="primary" disabled={!answer.trim()} onClick={() => takeAnswer()}>{t("manual.take")}</button>
                </div>
              </div>
            ) : (
              <button className="link manual-fix" onClick={() => setPasteOpen(true)} data-testid="open-paste">{t("manual.pasteOnlyButton")}</button>
            )
          )}
          {pastedAnswer && <p className="chat-note" data-testid="looks-like-answer">{t("manual.looksLikeAnswer")}</p>}
          {failedRender && (
            <button className="manual-fix" onClick={() => void prepareManual(t("manual.fixMessage"))}>{t("manual.sendErrors")}</button>
          )}
          {measurements.map((m, i) => (
            <div className="measure-row" key={i}>
              <input
                placeholder={t("chat.measureLabel")}
                value={m.label}
                onChange={(e) => setMeasurements((ms) => ms.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
              />
              <input
                inputMode="decimal"
                placeholder="mm"
                aria-label={`${m.label || t("chat.addMeasure")} (mm)`}
                value={m.value}
                onChange={(e) => setMeasurements((ms) => ms.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
              />
              <button className="link" aria-label={t("chat.removeMeasure")} onClick={() => setMeasurements((ms) => ms.filter((_, j) => j !== i))}><Icon name="x" /></button>
            </div>
          ))}
          {photos.length > 0 && (
            <div className="compose-photos" data-testid="compose-photos">
              {photos.map((p, i) => (
                <span key={i} className="compose-photo">
                  <button className="photo-open" onClick={() => setMeasuring(i)} aria-label={t("photoMeasure.open")} data-testid={`measure-photo-${i}`}>
                    <img src={p.thumb} alt="" />
                    <Icon name="ruler" size={14} />
                  </button>
                  <button className="link" aria-label={t("chat.removePhoto")} onClick={() => setPhotos((ps) => ps.filter((_, j) => j !== i))}><Icon name="x" /></button>
                </span>
              ))}
              <button className="link small" onClick={() => setMeasuring(0)}><Icon name="ruler" size={14} /> {t("photoMeasure.open")}</button>
            </div>
          )}
          {measuring !== undefined && photos[measuring] && (
            <PhotoMeasure
              src={photoDataUrl(photos[measuring]!)}
              onAdd={(label, mm) =>
                setMeasurements((ms) => [...ms.filter((m) => m.label.trim() || m.value.trim()), { label, value: String(mm) }])
              }
              onClose={() => setMeasuring(undefined)}
            />
          )}
          {photoError && <p className="chat-note error">{t("chat.photoError")}</p>}
          <textarea
            rows={3}
            placeholder={isNew ? t("chat.placeholderNew") : t("chat.placeholderMore")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void (manual ? prepareManual() : send());
            }}
          />
          <div className="chat-actions">
            <button className="link" onClick={() => setMeasurements((ms) => [...ms, { label: "", value: "" }])}>+ {t("chat.addMeasure")}</button>
            <button className="link" disabled={photos.length >= MAX_PHOTOS} onClick={() => fileRef.current?.click()}>+ {t("chat.addPhoto")}</button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden data-testid="photo-input" onChange={(e) => void addPhotos(e.target.files)} />
            {isNew && (
              <label className="field-inline small">
                <input type="checkbox" checked={buildOnCurrent} onChange={(e) => setBuildOnCurrent(e.target.checked)} />
                {t("chat.buildOnCurrent")}
              </label>
            )}
            {manual && pastedAnswer ? (
              <>
                <button disabled={sending} onClick={() => void prepareManual()}>{t("manual.prepare")}</button>
                <button className="primary" onClick={() => { takeAnswer(input); setInput(""); }}>{t("manual.takeFromInput")}</button>
              </>
            ) : manual ? (
              <button className="primary" disabled={!input.trim() || sending} onClick={() => void prepareManual()}>{t("manual.prepare")}</button>
            ) : busy ? (
              <button disabled={!jobId} onClick={() => jobId && void cancelDesign(jobId)}>{t("chat.stop")}</button>
            ) : (
              <button className="primary" disabled={!input.trim()} onClick={() => void send()}>{t("chat.send")}</button>
            )}
          </div>
          {input.trim() && !busy && !(manual && pastedAnswer) && (
            <p className="send-hint muted small" data-testid="send-hint">{t(MAC ? "chat.sendHintMac" : "chat.sendHint")}</p>
          )}
          </>
        )}
        {manualError && <p className="chat-note error">{t("manual.error")}</p>}
        <ChatConfig settings={settings} onSettings={setSettings} mode={mode} locked={chat.entries.length > 0} onMode={chooseMode} service={service.id} onService={setService} onSetup={setSetup} />
      </div>
    </div>
  );
}
