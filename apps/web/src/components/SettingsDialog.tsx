import { errorText } from "../errorText";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, health, logout, logoutAll, removePassword, restoreServerBackup, serverBackups, setDailyBackups, setPassword, startRollback, startUpdate, systemInfo, type RollbackInfo, type ServerBackups, type SystemInfo } from "../system/api";
import { SOURCE_URL, STATIC } from "../mode";
import { useAuth } from "./AuthGate";
import { library, type RestoreResult } from "../library/api";
import { downloadLibraryBackup, restoreLibraryFile } from "../library/backup";
import { toast } from "../toast";
import { PrintersSection } from "./PrintersSection";
import { MaterialsSection, type MaterialsProps } from "./MaterialsSection";
import { ScadLibsSection } from "./ScadLibsSection";
import { CostsSection } from "./CostsSection";
import { usePrinterSpec } from "../printers";
import { AmsSection } from "./AmsSection";
import { McpSection } from "./McpSection";
import { clearBrowserData } from "../system/clearData";
import { reportUrl } from "../report";
import { currentDevice, isStandalone, useInstall, usePersisted } from "../system/device";
import { setThemeSetting, useThemeSetting, type ThemeSetting } from "../theme";
import { Icon } from "./Icon";

/** The server asks for the same (MIN_PASSWORD in auth.ts). */
const MIN_PASSWORD = 10;

type Phase = "idle" | "pulling" | "restarting" | "done" | "failed";

export type SettingsFocus = "costs" | "materials" | "printers" | "libraries" | "backup" | "ams" | "mcp";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function SettingsDialog({ info, onInfo, onClose, printer, onPrinter, onRenamePrinter, materials, focus }: { info?: SystemInfo; onInfo: (i: SystemInfo) => void; onClose: () => void; printer: string; onPrinter: (name: string) => void; onRenamePrinter: (from: string, to: string) => Promise<void>; materials: Omit<MaterialsProps, "focus">; focus?: SettingsFocus | undefined }) {
  const { t, i18n } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [updateError, setUpdateError] = useState<string>();
  const [checking, setChecking] = useState(false);
  const [rollingBack, setRollingBack] = useState(false);

  const spec = usePrinterSpec(printer);

  useEffect(() => {
    ref.current?.showModal();
    // Opened to add a material: its name comes first.
    if (focus === "materials") ref.current?.querySelector<HTMLInputElement>("#settings-materials input")?.focus({ preventScroll: true });
    if (!focus) return;
    // Some sections load first (AMS, AI assistants), and others above grow: stay on it for a moment, unless the user scrolls.
    const dialog = ref.current;
    const go = () => dialog?.querySelector(`#settings-${focus}`)?.scrollIntoView({ block: "start" });
    const stop = () => clearInterval(timer);
    let left = 15;
    const timer = setInterval(() => {
      go();
      if (--left === 0) stop();
    }, 100);
    go();
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const e of events) dialog?.addEventListener(e, stop, { passive: true });
    return () => {
      stop();
      for (const e of events) dialog?.removeEventListener(e, stop);
    };
  }, [focus]);

  async function check() {
    setChecking(true);
    try {
      onInfo(await systemInfo(true));
    } finally {
      setChecking(false);
    }
  }

  async function update() {
    if (!window.confirm(t("update.confirm"))) return;
    const before = info?.commit;
    setUpdateError(undefined);
    setPhase("pulling");
    try {
      await startUpdate();
    } catch (e) {
      setPhase("failed");
      setUpdateError(errorText(e));
      return;
    }
    await waitForRestart(before);
  }

  async function rollback(restoreData: boolean) {
    const before = info?.commit;
    setUpdateError(undefined);
    setRollingBack(true);
    try {
      await startRollback(restoreData);
    } catch (e) {
      setPhase("failed");
      setUpdateError(errorText(e));
      return;
    }
    await waitForRestart(before);
  }

  async function waitForRestart(before: string | undefined) {
    setPhase("restarting");
    // The server goes away while its container is replaced; wait until a server answers with another version.
    const deadline = Date.now() + 5 * 60_000;
    let wentDown = false;
    while (Date.now() < deadline) {
      await wait(2000);
      const h = await health().catch(() => undefined);
      if (!h) {
        wentDown = true;
        continue;
      }
      if (h.commit !== before) {
        setPhase("done");
        await wait(1500);
        window.location.reload();
        return;
      }
      if (wentDown) {
        // Back with the old version: the helper rolled back.
        const now = await systemInfo().catch(() => undefined);
        if (now) onInfo(now);
        setPhase("failed");
        setUpdateError(now?.update.lastResult?.message ?? t("update.rolledBack"));
        return;
      }
    }
    setPhase("failed");
    setUpdateError(t("update.timeout"));
  }

  const u = info?.update;
  const built = info?.built ? new Date(info.built).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }) : undefined;
  const running = phase === "pulling" || phase === "restarting" || phase === "done";

  return (
    <dialog ref={ref} className="settings" onClose={onClose} onCancel={(e) => running && e.preventDefault()}>
      <div className="settings-head">
        <h2>{t("settings.title")}</h2>
        <button className="link" onClick={() => ref.current?.close()} disabled={running} aria-label={t("settings.close")}><Icon name="x" /></button>
      </div>

      <AppearanceSection />
      <PrintersSection printer={printer} onPrinter={onPrinter} onRename={onRenamePrinter} />
      <MaterialsSection {...materials} startNew={focus === "materials"} />
      <CostsSection printer={spec} />
      <ScadLibsSection />
      {!STATIC && <AmsSection printer={printer} />}
      {!STATIC && <McpSection />}

      {STATIC ? (
        <>
          <BrowserStorageSection />
          <OwnServerSection />
          <section data-testid="online-info">
            <h3>{t("info.title")}</h3>
            <p className="muted">
              {t("update.version")}: {__APP_BUILD__.commit ? __APP_BUILD__.commit.slice(0, 7) : "–"} ·{" "}
              {new Date(__APP_BUILD__.built).toLocaleDateString(i18n.language, { dateStyle: "medium" })}
            </p>
            <p className="muted small">
              <a href={reportUrl()} target="_blank" rel="noreferrer">{t("report.link")}</a>
            </p>
          </section>
        </>
      ) : (
      <section>
        <h3>{t("update.title")}</h3>
        <p className="muted">
          {t("update.version")}: {info?.commit ? info.commit.slice(0, 7) : info?.version ?? "?"}
          {built && ` · ${built}`}
          {" · "}
          <a href={reportUrl()} target="_blank" rel="noreferrer">{t("report.link")}</a>
        </p>
        {!u ? null : !u.supported ? (
          <UpdateSetup reason={u.reason} />
        ) : (
          <>
            {phase === "idle" && (
              <p className={u.available ? "update-available" : "muted"}>
                {checking
                  ? t("update.checking")
                  : u.checkError
                    ? t("update.checkFailed", { error: u.checkError })
                    : u.available
                      ? t("update.available")
                      : t("update.current")}
                {!checking && u.checkedAt && (
                  <span className="update-checked">
                    {" "}
                    {t("update.checkedAt", { when: new Date(u.checkedAt).toLocaleTimeString(i18n.language, { timeStyle: "short" }) })}
                  </span>
                )}
              </p>
            )}
            {phase !== "idle" && (
              <p className={phase === "failed" ? "chat-note error" : "update-available"}>
                {t(rollingBack && (phase === "restarting" || phase === "done") ? `update.rollback.phase.${phase}` : `update.phase.${phase}`)}
              </p>
            )}
            {updateError && <p className="chat-note error">{updateError}</p>}
            {phase === "idle" && u.lastResult && !u.lastResult.ok && <p className="chat-note error">{t("update.lastFailed", { error: u.lastResult.message })}</p>}
            {phase === "idle" && u.lastResult?.ok && (
              <p className="muted">
                {t("update.lastDone", { when: new Date(u.lastResult.at).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }) })}
              </p>
            )}
            <div className="settings-actions">
              <button onClick={() => void check()} disabled={checking || running}>{t("update.check")}</button>
              <PasswordGuard>
                <button className="primary" onClick={() => void update()} disabled={!u.available || running}>{t("update.now")}</button>
              </PasswordGuard>
            </div>
            {info?.rollback && phase === "idle" && <RollbackBox info={info.rollback} onGo={(data) => void rollback(data)} />}
          </>
        )}
      </section>

      )}

      <BackupSection />
      {!STATIC && <OnlineSection />}
      {!STATIC && <PasswordSection />}
    </dialog>
  );
}

/** Partailor Online: where the data lives, whether the browser keeps it, and installing the app. */
function BrowserStorageSection() {
  const { t } = useTranslation();
  const [persisted, persist] = usePersisted();
  const [asked, setAsked] = useState(false);
  const install = useInstall();
  const standalone = isStandalone();
  const device = currentDevice();
  const installHint = { ios: "browserStorage.installIos", android: "browserStorage.installAndroid", desktop: "browserStorage.installOther" } as const;
  return (
    <section data-testid="browser-storage" data-device={device}>
      <h3>{t("browserStorage.title")}</h3>
      <p className="muted">{t("browserStorage.hint")}</p>
      <p className="muted">{t("browserStorage.offline")}</p>
      {persisted !== undefined && (
        <p className="muted" data-testid="storage-persisted">
          {persisted ? t("browserStorage.persisted") : t("browserStorage.notPersisted")}
          {!persisted && asked && <> {t("browserStorage.refused")}</>}
        </p>
      )}
      {standalone ? (
        <p className="muted">{t(device === "ios" ? "browserStorage.installedIos" : "browserStorage.installed")}</p>
      ) : (
        <p className={device === "ios" ? "storage-warning" : "muted"} data-testid="install-hint">{t(installHint[device])}</p>
      )}
      {(persisted === false || (install && !standalone)) && (
        <div className="settings-actions">
          {persisted === false && <button onClick={() => void persist().then(() => setAsked(true))} data-testid="storage-persist">{t("browserStorage.persist")}</button>}
          {install && !standalone && <button className="primary" onClick={() => void install()} data-testid="install-app">{t("browserStorage.install")}</button>}
        </div>
      )}
      <ClearDataBox />
    </section>
  );
}

/** Partailor Online: what the self-hosted edition adds, and where its installation guide is. */
function OwnServerSection() {
  const { t } = useTranslation();
  const points = t("ownServer.points", { returnObjects: true }) as unknown as string[];
  return (
    <section data-testid="own-server">
      <h3>{t("ownServer.title")}</h3>
      <p className="muted">{t("ownServer.text")}</p>
      <ul className="muted compact-list">{points.map((p) => <li key={p}>{p}</li>)}</ul>
      <p className="muted">{t("ownServer.move")}</p>
      <p className="muted small">
        <a href={`${SOURCE_URL}#install-partailor-server`} target="_blank" rel="noreferrer">{t("ownServer.link")}</a>
      </p>
    </section>
  );
}

/** Deletes everything Partailor Online keeps in this browser, after offering a backup. */
function ClearDataBox() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!open) {
    return (
      <div className="settings-actions">
        <button className="link danger" onClick={() => setOpen(true)} data-testid="clear-data">{t("clearData.button")}</button>
      </div>
    );
  }
  const clear = async () => {
    setBusy(true);
    try {
      await clearBrowserData();
      window.location.reload();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <div className="storage-warning" data-testid="clear-data-confirm">
      <p>{t("clearData.text")}</p>
      {error && <p className="chat-note error">{error}</p>}
      <div className="settings-actions">
        <button onClick={() => void downloadLibraryBackup().catch((e: Error) => setError(errorText(e)))}>{t("backup.download")}</button>
        <button className="danger-button" disabled={busy} onClick={() => void clear()} data-testid="clear-data-yes">{t("clearData.confirm")}</button>
        <button className="link" onClick={() => setOpen(false)}>{t("clearData.cancel")}</button>
      </div>
    </div>
  );
}

/** Points to the browser-only version this install also serves under /online/, if it does. */
function OnlineSection() {
  const { t } = useTranslation();
  const url = `${import.meta.env.BASE_URL}online/`;
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(url, { method: "HEAD" }).then(
      (r) => live && setAvailable(r.ok && (r.headers.get("content-type") ?? "").includes("html")),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [url]);
  if (!available) return null;
  return (
    <section data-testid="online-version">
      <h3>{t("online.title")}</h3>
      <p className="muted">{t("online.hint")}</p>
      <div className="settings-actions">
        <a className="button" href={url} target="_blank" rel="noopener">{t("online.open")}</a>
      </div>
    </section>
  );
}

/** "Back to the previous version": asks whether the data goes back too (the default) or stays. */
function RollbackBox({ info, onGo }: { info: RollbackInfo; onGo: (restoreData: boolean) => void }) {
  const { t, i18n } = useTranslation();
  const { status } = useAuth();
  const [open, setOpen] = useState(false);
  const canRestore = !!info.snapshotAt;
  const canKeep = !info.migrated;
  const [restore, setRestore] = useState(canRestore);
  if (!status.passwordSet) return null;
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const version = [info.commit?.slice(0, 7), info.built && when(info.built)].filter(Boolean).join(" · ") || "?";
  if (!open) {
    return (
      <div className="settings-actions">
        <button className="link" onClick={() => setOpen(true)} data-testid="rollback-open">{t("update.rollback.button")}</button>
      </div>
    );
  }
  return (
    <div className="rollback-box" data-testid="rollback">
      <p><strong>{t("update.rollback.title")}</strong></p>
      <p className="muted">{t("update.rollback.previous", { version })}</p>
      {canRestore && (
        <label className="choice">
          <input type="radio" name="rollback-data" checked={restore} onChange={() => setRestore(true)} data-testid="rollback-with-data" />
          <span>
            {t("update.rollback.withData")}
            <span className="muted small block">{t("update.rollback.withDataHint", { when: when(info.snapshotAt!) })}</span>
          </span>
        </label>
      )}
      <label className={`choice${canKeep ? "" : " disabled"}`}>
        <input type="radio" name="rollback-data" checked={!restore} disabled={!canKeep} onChange={() => setRestore(false)} data-testid="rollback-keep-data" />
        <span>
          {t("update.rollback.keepData")}
          <span className="muted small block">{t(canKeep ? "update.rollback.keepDataHint" : "update.rollback.mustRestore")}</span>
        </span>
      </label>
      {!canRestore && <p className="muted small">{t("update.rollback.noSnapshot")}</p>}
      <div className="settings-actions">
        <button className="primary" disabled={(restore && !canRestore) || (!restore && !canKeep)} onClick={() => onGo(restore)} data-testid="rollback-go">{t("update.rollback.confirm")}</button>
        <button className="link" onClick={() => setOpen(false)}>{t("update.rollback.cancel")}</button>
      </div>
    </div>
  );
}

/** Server: the nightly backup files (and the one made before going back), with a switch, download and restore. */
function ServerBackupsBox({ onRestored }: { onRestored: (r: RestoreResult) => void }) {
  const { t, i18n } = useTranslation();
  const [data, setData] = useState<ServerBackups>();
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    serverBackups().then((d) => live && setData(d), () => {});
    return () => {
      live = false;
    };
  }, []);
  if (!data?.available) return null;
  const when = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const add = async (name: string, at: string) => {
    if (!window.confirm(t("backup.auto.restoreConfirm", { when: when(at) }))) return;
    setBusy(name);
    setError(undefined);
    try {
      onRestored(await restoreServerBackup(name));
      toast(t("toast.restored"));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <div className="server-backups" data-testid="server-backups">
      <h4>{t("backup.auto.title")}</h4>
      <label className="choice">
        <input
          type="checkbox"
          checked={data.enabled}
          onChange={(e) => {
            const enabled = e.target.checked;
            setData({ ...data, enabled });
            setDailyBackups(enabled).then(setData, (err: Error) => {
              setData({ ...data, enabled: !enabled });
              setError(errorText(err));
            });
          }}
          data-testid="daily-backups"
        />
        <span>
          {t("backup.auto.toggle")}
          <span className="muted small block">{t("backup.auto.hint")}</span>
        </span>
      </label>
      {data.backups.length === 0 ? (
        <p className="muted small">{t("backup.auto.none")}</p>
      ) : (
        <ul className="backup-list">
          {data.backups.map((b) => (
            <li key={b.name}>
              <span>
                {when(b.at)}
                <span className="muted small block">
                  {t(b.kind === "daily" ? "backup.auto.daily" : "backup.auto.beforeRollback")} · {b.size < 1024 * 1024 ? `${Math.max(1, Math.round(b.size / 1024))} KB` : `${(b.size / 1024 / 1024).toFixed(1)} MB`}
                </span>
              </span>
              <span className="backup-actions">
                <a className="button" href={`api/backups/${encodeURIComponent(b.name)}`} download>{t("backup.auto.download")}</a>
                <button disabled={!!busy} onClick={() => void add(b.name, b.at)}>{t("backup.auto.restore")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {error && <p className="chat-note error">{t("backup.failed", { error })}</p>}
    </div>
  );
}

/** The update needs a password: without one, explain instead of showing the button. */
function PasswordGuard({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { status } = useAuth();
  return status.passwordSet ? <>{children}</> : <span className="muted">{t("update.needsPassword")}</span>;
}

function UpdateSetup({ reason }: { reason?: string }) {
  const { t } = useTranslation();
  const command =
    "sudo docker run -d --name partailor --restart unless-stopped -p 8080:8080 -v DATA:/data " +
    "-v /var/run/docker.sock:/var/run/docker.sock ghcr.io/dhirschi/partailor:latest";
  return (
    <div className="update-setup">
      <p className="muted">
        {t(
          reason === "home_assistant"
            ? "update.homeAssistant"
            : reason === "not_in_container"
              ? "update.notDocker"
              : reason === "pinned_digest"
                ? "update.pinned"
                : "update.setup",
        )}
      </p>
      {reason === "no_socket" && (
        <>
          <pre>{"sudo docker rm -f partailor\n" + command}</pre>
          <p className="muted">{t("update.setupNote")}</p>
        </>
      )}
    </div>
  );
}

function PasswordSection() {
  const { t } = useTranslation();
  const { status, setStatus } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [message, setMessage] = useState<{ error: boolean; text: string }>();

  const fail = (e: unknown) =>
    setMessage({
      error: true,
      text: e instanceof ApiError && e.code === "wrong_password" ? t("auth.wrong") : e instanceof ApiError && e.code === "password_too_short" ? t("auth.tooShort") : t("auth.failed"),
    });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (next !== repeat) return setMessage({ error: true, text: t("auth.mismatch") });
    try {
      setStatus(await setPassword(next, status.passwordSet ? current : undefined));
      setMessage({ error: false, text: t(status.passwordSet ? "auth.changed" : "auth.set") });
      setCurrent("");
      setNext("");
      setRepeat("");
    } catch (err) {
      fail(err);
    }
  }

  async function remove() {
    try {
      setStatus(await removePassword(current));
      setMessage({ error: false, text: t("auth.removed") });
      setCurrent("");
    } catch (err) {
      fail(err);
    }
  }

  return (
    <section>
      <h3>{t("auth.title")}</h3>
      {status.damaged ? (
        <p className="chat-note error" data-testid="settings-damaged">{t("auth.damagedHere")}</p>
      ) : (
        <p className="muted">{t(status.passwordSet ? "auth.isSet" : "auth.notSet")}</p>
      )}
      <form className="password-form" onSubmit={save}>
        {status.passwordSet && (
          <label className="field">
            {t("auth.current")}
            <input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </label>
        )}
        <label className="field">
          {t(status.passwordSet ? "auth.new" : "auth.password")}
          <input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-describedby="password-min" />
          <small id="password-min" className="muted">{t("auth.tooShort")}</small>
        </label>
        <label className="field">
          {t("auth.repeat")}
          <input type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </label>
        {message && <p className={message.error ? "chat-note error" : "chat-note"}>{message.text}</p>}
        <div className="settings-actions">
          <button className="primary" disabled={next.length < MIN_PASSWORD || !repeat || (status.passwordSet && !current)}>
            {t(status.passwordSet ? "auth.change" : "auth.setButton")}
          </button>
          {status.damaged && <button type="button" onClick={() => void remove()}>{t("auth.startOpen")}</button>}
          {status.passwordSet && (
            <>
              <button type="button" disabled={!current} onClick={() => void remove()}>{t("auth.remove")}</button>
              <button type="button" className="link" onClick={() => void logout().then(() => setStatus({ ...status, loggedIn: false }), fail)}>{t("auth.logout")}</button>
              <button type="button" className="link" onClick={() => window.confirm(t("auth.logoutAllConfirm")) && void logoutAll().then(() => setStatus({ ...status, loggedIn: false }), fail)} data-testid="logout-all">{t("auth.logoutAll")}</button>
            </>
          )}
        </div>
      </form>
    </section>
  );
}


/** Library and profiles as one file to keep elsewhere, and adding such a file back. */
function BackupSection() {
  const { t } = useTranslation();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RestoreResult>();
  const [error, setError] = useState<string>();

  async function restore(file: File) {
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      setResult(await restoreLibraryFile(file));
      toast(t("toast.restored"));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <section id="settings-backup" data-testid="backup">
      <h3>{t("backup.title")}</h3>
      <p className="muted">{t("backup.hint")}</p>
      <div className="settings-actions">
        {library.kind === "server" ? (
          // A plain link lets the browser stream a large file straight to disk.
          <a className="button" href="api/backup" download data-testid="backup-download" onClick={() => toast(t("toast.backup"))}>{t("backup.download")}</a>
        ) : (
          <button data-testid="backup-download" onClick={() => void downloadLibraryBackup().catch((e: Error) => setError(errorText(e)))}>{t("backup.download")}</button>
        )}
        <button onClick={() => fileRef.current?.click()} disabled={busy}>{t(busy ? "backup.restoring" : "backup.restore")}</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden data-testid="backup-file" onChange={(e) => e.target.files?.[0] && void restore(e.target.files[0])} />
      </div>
      {library.kind === "server" && <ServerBackupsBox onRestored={setResult} />}
      {error && <p className="chat-note error">{t("backup.failed", { error })}</p>}
      {result && (
        <div className="chat-note" data-testid="backup-result">
          <p>{t("backup.done", { parts: result.partsAdded, profiles: result.profilesAdded, printers: result.printersAdded })}</p>
          {result.partsKept + result.profilesKept + result.printersKept > 0 && <p className="muted">{t("backup.kept", { count: result.partsKept + result.profilesKept + result.printersKept })}</p>}
          <button onClick={() => window.location.reload()}>{t("backup.reload")}</button>
        </div>
      )}
    </section>
  );
}

/** Light or dark, and the language (on phones the header has no room for the language switch). */
function AppearanceSection() {
  const { t, i18n } = useTranslation();
  const theme = useThemeSetting();
  const lang = i18n.language.startsWith("de") ? "de" : "en";
  return (
    <section data-testid="appearance">
      <h3>{t("appearance.title")}</h3>
      <div className="appearance-row">
        <span>{t("appearance.theme")}</span>
        <div className="segmented" role="radiogroup" aria-label={t("appearance.theme")}>
          {(["system", "light", "dark"] as ThemeSetting[]).map((v) => (
            <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? "active" : ""} onClick={() => setThemeSetting(v)} data-testid={`theme-${v}`}>
              {t(`appearance.${v}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="appearance-row">
        <span>{t("appearance.language")}</span>
        <div className="segmented" role="radiogroup" aria-label={t("appearance.language")}>
          {(["de", "en"] as const).map((v) => (
            <button key={v} role="radio" aria-checked={lang === v} className={lang === v ? "active" : ""} onClick={() => void i18n.changeLanguage(v)} data-testid={`lang-${v}`}>
              {v === "de" ? "Deutsch" : "English"}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
