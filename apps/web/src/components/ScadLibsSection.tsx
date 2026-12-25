import { checkScadLibName, isSingleFile, readScadLib, type ScadLib, type ScadLibSummary } from "@partailor/core";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../errorText";
import { library } from "../library/api";
import { deleteScadLib, findScadLib, saveScadLib, shareWithAi, useScadLibs } from "../scadLibs";
import { toast } from "../toast";

interface Draft extends Pick<ScadLib, "name" | "files" | "ai"> {
  /** What saving replaces, with the saved parts that use it. */
  replaces?: { name: string; parts: string[] };
}

const READ_ERRORS = ["no_scad", "not_zip", "not_text", "lib_too_big"];
const usersOf = async (name: string) => (await library.partsUsingScadLib(name)).map((p) => p.name);

/** How to include a library: a folder's file named like it, else a usual main file, else its first one. */
function includeLine({ name, paths }: { name: string; paths: string[] }): string {
  if (isSingleFile(name)) return `include <${name}>`;
  const top = paths.filter((p) => /\.scad$/i.test(p)).sort((a, b) => a.split("/").length - b.split("/").length);
  const usual = [`${name}.scad`, "std.scad", "core.scad", "main.scad", "all.scad"].map((n) => n.toLowerCase());
  return `include <${name}/${top.find((p) => usual.includes(p.toLowerCase())) ?? top[0]}>`;
}

/** Settings → Libraries: the user's own OpenSCAD files, to include in every part. */
export function ScadLibsSection() {
  const { t, i18n } = useTranslation();
  const libs = useScadLibs();
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);
  /** The library a picked file replaces, else it is a new one. */
  const target = useRef<ScadLibSummary>(undefined);

  const size = (n: number) => `${Math.max(1, Math.round(n / 1000)).toLocaleString(i18n.language)} kB`;
  const names = (list: string[]) => (list.length > 6 ? `${list.slice(0, 6).join(", ")} ${t("scadLibs.more", { count: list.length - 6 })}` : list.join(", "));
  const info = (l: { paths: string[]; size: number }) => `${t("scadLibs.files", { count: l.paths.length })} · ${size(l.size)}`;

  const pick = (lib?: ScadLibSummary) => {
    target.current = lib;
    setError(undefined);
    picker.current?.click();
  };

  async function read(file: File) {
    const old = target.current;
    setDraft(undefined);
    setError(undefined);
    try {
      const got = readScadLib(file.name, new Uint8Array(await file.arrayBuffer()));
      if (old && isSingleFile(old.name) !== isSingleFile(got.name)) return setError(t(isSingleFile(old.name) ? "scadLibs.needsFile" : "scadLibs.needsZip", { name: old.name }));
      const same = old ?? findScadLib(got.name);
      setDraft({ name: same?.name ?? got.name, files: got.files, ai: same?.ai ?? false, ...(same ? { replaces: { name: same.name, parts: await usersOf(same.name) } } : {}) });
    } catch (e) {
      const code = (e as Error).message;
      setError(READ_ERRORS.includes(code) ? t(`scadLibs.error.${code}`) : errorText(e));
    }
  }

  async function save() {
    if (!draft) return;
    setError(undefined);
    const single = Object.keys(draft.files).length === 1 && isSingleFile(Object.keys(draft.files)[0]!);
    let name = draft.name.trim();
    if (single && !isSingleFile(name)) name += ".scad";
    try {
      checkScadLibName(name);
      if (!single && isSingleFile(name)) throw new Error();
    } catch {
      return setError(t("scadLibs.error.name"));
    }
    try {
      // A name changed to one that exists: ask before that one goes.
      const other = findScadLib(name);
      if (other && other.name !== draft.replaces?.name) return setDraft({ ...draft, name: other.name, replaces: { name: other.name, parts: await usersOf(other.name) } });
      await saveScadLib({ name, files: single ? { [name]: Object.values(draft.files)[0]! } : draft.files, ai: draft.ai });
      setDraft(undefined);
      toast(t("scadLibs.saved"));
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function remove(l: ScadLibSummary) {
    try {
      const parts = await usersOf(l.name);
      if (!window.confirm(parts.length ? t("scadLibs.removeUsed", { name: l.name, parts: names(parts) }) : t("scadLibs.removeConfirm", { name: l.name }))) return;
      await deleteScadLib(l.name);
      toast(t("scadLibs.removed"));
    } catch (e) {
      toast(errorText(e));
    }
  }

  return (
    <section id="settings-libraries" data-testid="scad-libs">
      <h3>{t("scadLibs.title")}</h3>
      <p className="muted">{t("scadLibs.hint")}</p>
      <input
        ref={picker}
        type="file"
        accept=".scad,.zip,text/plain,application/zip"
        hidden
        data-testid="scad-lib-file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void read(file);
        }}
      />
      {!draft && (
        <div className="settings-actions">
          <button onClick={() => pick()} data-testid="scad-lib-add">{t("scadLibs.add")}</button>
        </div>
      )}

      {draft && (
        <form
          className="printer-form"
          data-testid="scad-lib-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="field">
            {t("scadLibs.name")}
            <input
              type="text"
              value={draft.name}
              onChange={(e) => {
                const { replaces: _, ...rest } = draft;
                setDraft({ ...rest, name: e.target.value });
              }}
              data-testid="scad-lib-name"
            />
            <small className="muted">
              {info({ paths: Object.keys(draft.files), size: Object.values(draft.files).reduce((n, f) => n + f.length, 0) })}
            </small>
          </label>
          <label className="check">
            <input type="checkbox" checked={draft.ai} onChange={(e) => setDraft({ ...draft, ai: e.target.checked })} data-testid="scad-lib-form-ai" />
            <span>{t("scadLibs.ai")}</span>
          </label>
          <p className="muted small">{t("scadLibs.aiHint")}</p>
          {draft.replaces && (
            <p className="chat-note" data-testid="scad-lib-replaces">
              {t("scadLibs.replaces", { name: draft.replaces.name })} {draft.replaces.parts.length > 0 && t("scadLibs.usedBy", { parts: names(draft.replaces.parts) })}
            </p>
          )}
          <div className="settings-actions">
            <button className="primary" disabled={!draft.name.trim()} data-testid="scad-lib-save">{t(draft.replaces ? "scadLibs.replace" : "scadLibs.save")}</button>
            <button type="button" onClick={() => { setDraft(undefined); setError(undefined); }}>{t("scadLibs.cancel")}</button>
          </div>
        </form>
      )}
      {error && <p className="chat-note error" data-testid="scad-lib-error">{error}</p>}

      {libs.length === 0 ? (
        <p className="muted">{t("scadLibs.none")}</p>
      ) : (
        <ul className="printer-list" data-testid="scad-lib-list">
          {libs.map((l) => (
            <li key={l.name}>
              <span className="printer-info">
                <strong>{l.name}</strong>
                <code className="small">{includeLine(l)}</code>
                <span className="muted small">{info(l)}</span>
                <label className="check small">
                  <input type="checkbox" checked={l.ai} onChange={(e) => shareWithAi(l.name, e.target.checked).catch((err: unknown) => toast(errorText(err)))} />
                  <span>{t("scadLibs.ai")}</span>
                </label>
              </span>
              <span className="printer-buttons">
                <button type="button" onClick={() => pick(l)}>{t("scadLibs.replace")}</button>
                <button type="button" className="link" onClick={() => void remove(l)}>{t("scadLibs.remove")}</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
