import { materialName } from "@partailor/core";
import { errorText } from "../errorText";
import { focusHeading } from "../focus";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  library,
  type Part,
  type PartSummary,
  type VersionSummary,
} from "../library/api";
import { RatingText } from "./RatingText";
import { RateVersion, RATING_ICON } from "./RateVersion";
import { versionChanges, type VersionChanges } from "../part/changes";
import { copyName, duplicatePart, loadSort, renameTag, saveSort, SORTS, sortParts, type Sort } from "../library/actions";
import { allTags, filterByTags, loadSelected, saveSelected, tagChips } from "../library/tags";
import { BatchBar, type BatchState, type BatchTrouble } from "./BatchBar";
import { Icon } from "./Icon";
import { Thumb } from "./Thumb";
import { VersionCompare } from "./VersionCompare";

interface Props {
  openPartId: string | undefined;
  /** Changes whenever something was saved, so lists reload. */
  revision: number;
  /** Opening is blocked while a design turn is running. */
  canOpen: boolean;
  onOpen: (part: Part, n: number) => void;
  /** Shares a version as a link. */
  onShare?: (part: Part, n: number) => void;
  onDeleted: (id: string) => void;
  onRenamed: (id: string, name: string) => void;
  /** Feedback was added or removed (profile suggestions may change). */
  onFeedback: () => void;
  /** Set while several parts are being made. */
  batch: BatchState | undefined;
  trouble: BatchTrouble | undefined;
  canExport: boolean;
  /** The open part, while it has changes that are not saved. */
  unsavedPartId: string | undefined;
  onExport: (parts: { id: string; name: string }[], to: "plate" | "zip") => void;
  onCancelExport: () => void;
  onDismissTrouble: () => void;
}

const ICON = RATING_ICON;

/** The last search, kept while another pane is open. */
let lastQuery = "";

export function LibraryPanel({ openPartId, revision, canOpen, onOpen, onShare, onDeleted, onRenamed, onFeedback, batch, trouble, canExport, unsavedPartId, onExport, onCancelExport, onDismissTrouble }: Props) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState(lastQuery);
  useEffect(() => {
    lastQuery = query;
  }, [query]);
  const [parts, setParts] = useState<PartSummary[]>();
  const [selected, setSelected] = useState<string>();
  const [error, setError] = useState<string>();
  const [tagFilter, setTagFilter] = useState(loadSelected);
  /** Bumped when coming back from a part, whose name or tags may have changed. */
  const [reloads, setReloads] = useState(0);
  const [sort, setSort] = useState(loadSort);
  const [managing, setManaging] = useState(false);
  /** The picked parts (name by id) while picking several; they stay picked while searching. */
  const [picked, setPicked] = useState<ReadonlyMap<string, string>>();
  const pick = (p: PartSummary) => {
    const next = new Map(picked);
    if (!next.delete(p.id)) next.set(p.id, p.name);
    setPicked(next);
  };
  const showError = useCallback((e: Error) => setError(errorText(e)), []);

  const toggleTag = (tag: string) => {
    const lower = tag.toLocaleLowerCase();
    const next = tagFilter.some((t) => t.toLocaleLowerCase() === lower) ? tagFilter.filter((t) => t.toLocaleLowerCase() !== lower) : [...tagFilter, tag];
    setTagFilter(next);
    saveSelected(next);
  };
  const chips = useMemo(() => tagChips(parts ?? [], tagFilter), [parts, tagFilter]);
  const shown = useMemo(
    () => (parts ? sortParts(filterByTags(parts, tagFilter), sort, i18n.language) : undefined),
    [parts, tagFilter, sort, i18n.language],
  );

  useEffect(() => {
    const handle = setTimeout(() => {
      library.listParts(query).then(
        (p) => {
          setParts(p);
          setError(undefined);
        },
        (e: Error) => setError(errorText(e)),
      );
    }, 150);
    return () => clearTimeout(handle);
  }, [query, revision, reloads]);

  if (selected) {
    return (
      <PartDetail
        id={selected}
        revision={revision}
        canOpen={canOpen}
        onBack={() => {
          setSelected(undefined);
          setReloads((n) => n + 1);
        }}
        onOpen={onOpen}
        {...(onShare ? { onShare } : {})}
        onFeedback={onFeedback}
        onDuplicated={(copy) => setSelected(copy)}
        onRenamed={onRenamed}
        onDeleted={(id) => {
          setSelected(undefined);
          setParts((ps) => ps?.filter((p) => p.id !== id));
          onDeleted(id);
        }}
      />
    );
  }

  return (
    <div className="library" data-testid="library">
      <div className="panel-head">
        <h2 tabIndex={-1} ref={focusHeading}>{t("library.title")}</h2>
        {!!parts && (parts.length > 0 || picked) && (
          <button disabled={!!batch} onClick={() => setPicked(picked ? undefined : new Map())} aria-pressed={!!picked} data-testid="pick-parts">
            {t(picked ? "batch.done" : "batch.pick")}
          </button>
        )}
      </div>
      <div className="library-tools">
        <input type="search" placeholder={t("library.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
        <select
          aria-label={t("library.sort")}
          value={sort}
          onChange={(e) => {
            const next = e.target.value as Sort;
            setSort(next);
            saveSort(next);
          }}
        >
          {SORTS.map((s) => <option key={s} value={s}>{t(`library.sortBy.${s}`)}</option>)}
        </select>
      </div>
      {error && <p className="chat-note error">{t("library.error")}</p>}
      {chips.length > 0 && (
        <div className="tag-filter" role="group" aria-label={t("library.tagFilter")} data-testid="tag-filter">
          {chips.map((c) => (
            <button key={c.tag} className={`tag-chip ${c.on ? "on" : ""}`} aria-pressed={c.on} onClick={() => toggleTag(c.tag)}>
              {c.tag} <span className="tag-count">{c.count}</span>
            </button>
          ))}
          {tagFilter.length > 0 && (
            <button className="link small" onClick={() => (setTagFilter([]), saveSelected([]))}>
              {t("library.clearTags")}
            </button>
          )}
          <button className="link small" aria-expanded={managing} onClick={() => setManaging(!managing)}>
            {managing ? t("library.manageDone") : t("library.manageTags")}
          </button>
        </div>
      )}
      {managing && chips.length > 0 && (
        <TagManager
          revision={reloads + revision}
          onChanged={(from, to) => {
            const lower = from.toLocaleLowerCase();
            const next = tagFilter.flatMap((x) => (x.toLocaleLowerCase() === lower ? (to ? [to] : []) : [x]));
            setTagFilter(next);
            saveSelected(next);
            setReloads((n) => n + 1);
          }}
          onError={showError}
        />
      )}
      {shown?.length === 0 && <p className="muted">{query || tagFilter.length ? t("library.noMatch") : t("library.empty")}</p>}
      <ul className="part-grid">
        {shown?.map((p) => (
          <li key={p.id}>
            <button
              className={`part-card ${p.id === openPartId ? "active" : ""} ${picked?.has(p.id) ? "picked" : ""}`}
              onClick={() => (picked ? pick(p) : setSelected(p.id))}
              {...(picked ? { "aria-pressed": picked.has(p.id) } : {})}
            >
              {picked && <span className="pick-mark" aria-hidden>{picked.has(p.id) && <Icon name="check" size={14} />}</span>}
              <Thumb id={p.id} n={p.latest.n} has={p.latest.hasThumbnail} />
              <span className="part-name">{p.name}</span>
              <span className="muted small">
                v{p.latest.n} · {materialName(p.latest)}
                {p.lastRating && <span className={`rating rating-${p.lastRating}`}> {ICON[p.lastRating]}</span>}
              </span>
              {p.tags.length > 0 && <span className="part-tags small">{p.tags.join(" · ")}</span>}
            </button>
          </li>
        ))}
      </ul>
      {(picked || batch || trouble) && (
        <BatchBar
          count={picked?.size}
          batch={batch}
          trouble={trouble}
          canExport={canExport}
          unsaved={!!unsavedPartId && !!picked?.has(unsavedPartId)}
          onAll={shown?.some((p) => !picked?.has(p.id)) ? () => setPicked(new Map([...(picked ?? []), ...shown.map((p) => [p.id, p.name] as const)])) : undefined}
          onExport={(to) => {
            onExport([...picked!].map(([id, name]) => ({ id, name })), to);
            setPicked(undefined);
          }}
          onCancel={onCancelExport}
          onDismiss={onDismissTrouble}
        />
      )}
    </div>
  );
}

function TagManager({ revision, onChanged, onError }: { revision: number; onChanged: (from: string, to: string) => void; onError: (e: Error) => void }) {
  const { t } = useTranslation();
  const [tags, setTags] = useState<string[]>();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    library.listParts().then((ps) => setTags(allTags(ps)), onError);
  }, [revision, onError]);

  async function apply(from: string, to: string) {
    setBusy(true);
    try {
      await renameTag(library, from, to);
      setDrafts((d) => {
        const { [from]: _, ...rest } = d;
        return rest;
      });
      onChanged(from, to.replace(/\s+/g, " ").trim());
    } catch (e) {
      onError(e as Error);
    } finally {
      setBusy(false);
    }
  }

  if (!tags) return null;
  return (
    <ul className="tag-manager" data-testid="tag-manager">
      {tags.map((tag) => {
        const draft = drafts[tag] ?? tag;
        const changed = draft.trim() !== "" && draft.trim() !== tag;
        return (
          <li key={tag}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (changed) void apply(tag, draft);
              }}
            >
              <input value={draft} maxLength={30} aria-label={t("library.renameTag", { tag })} onChange={(e) => setDrafts({ ...drafts, [tag]: e.target.value })} />
              <button type="submit" disabled={!changed || busy}>{t("library.rename")}</button>
              <button
                type="button"
                className="link danger"
                disabled={busy}
                aria-label={t("library.deleteTag", { tag })}
                onClick={() => {
                  if (window.confirm(t("library.confirmDeleteTag", { tag }))) void apply(tag, "");
                }}
              >
                <Icon name="x" />
              </button>
            </form>
          </li>
        );
      })}
    </ul>
  );
}

interface DetailProps {
  id: string;
  revision: number;
  canOpen: boolean;
  onBack: () => void;
  onOpen: (part: Part, n: number) => void;
  onShare?: (part: Part, n: number) => void;
  onDeleted: (id: string) => void;
  onRenamed: (id: string, name: string) => void;
  onDuplicated: (id: string) => void;
  onFeedback: () => void;
}

function PartDetail({ id, revision, canOpen, onBack, onOpen, onShare, onDeleted, onRenamed, onDuplicated, onFeedback }: DetailProps) {
  const { t, i18n } = useTranslation();
  const [part, setPart] = useState<Part>();
  const [renaming, setRenaming] = useState<string>();
  const [error, setError] = useState<string>();

  const reload = useCallback(
    () =>
      library.getPart(id).then(
        (p) => (p ? setPart(p) : setError(t("library.missing"))),
        (e: Error) => setError(errorText(e)),
      ),
    [id, t],
  );
  useEffect(() => void reload(), [reload, revision]);

  // Changes between neighbouring versions, from their saved values and code.
  const [changes, setChanges] = useState<Map<number, VersionChanges>>(new Map());
  const versionKey = part?.history.map((v) => v.n).join(",") ?? "";
  useEffect(() => {
    if (!part || part.history.length < 2) return setChanges(new Map());
    let live = true;
    const ns = part.history.slice(0, 30).map((v) => v.n);
    Promise.all(ns.map((n) => library.getVersion(id, n))).then((versions) => {
      if (!live) return;
      const byN = new Map(versions.filter((v): v is NonNullable<typeof v> => !!v).map((v) => [v.n, v]));
      const out = new Map<number, VersionChanges>();
      const sorted = [...byN.keys()].sort((a, b) => a - b);
      sorted.forEach((n, i) => {
        if (i === 0) return;
        const prev = byN.get(sorted[i - 1]!)!;
        const cur = byN.get(n)!;
        out.set(n, versionChanges(prev, cur, i18n.language));
      });
      setChanges(out);
    }, () => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, versionKey, i18n.language]);

  if (!part) return error ? <p className="chat-note error">{error}</p> : null;

  const date = (iso: string) => new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" });
  const fail = (e: Error) => setError(errorText(e));

  return (
    <div className="library" data-testid="part-detail">
      <div className="panel-head">
        <button className="link" onClick={onBack}><Icon name="arrowLeft" /> {t("library.back")}</button>
        <span className="panel-head-actions">
          <button
            className="link"
            onClick={() =>
              duplicatePart(library, id, part.history[0]!.n, copyName(part.name, t("library.copySuffix"))).then(
                (copy) => copy && onDuplicated(copy.id),
                fail,
              )
            }
          >
            {t("library.duplicate")}
          </button>
          <button
            className="link danger"
            onClick={() => {
              if (window.confirm(t("library.confirmDelete", { name: part.name }))) library.deletePart(id).then(() => onDeleted(id), fail);
            }}
          >
            {t("library.delete")}
          </button>
        </span>
      </div>

      {renaming === undefined ? (
        <h2 className="part-title" tabIndex={-1} ref={focusHeading}>
          {part.name}
          <button className="link" aria-label={t("library.rename")} onClick={() => setRenaming(part.name)}><Icon name="pencil" /></button>
        </h2>
      ) : (
        <form
          className="part-form"
          onSubmit={(e) => {
            e.preventDefault();
            library.renamePart(id, renaming).then(() => {
              onRenamed(id, renaming.trim());
              setRenaming(undefined);
              void reload();
            }, fail);
          }}
        >
          <input aria-label={t("part.namePlaceholder")} value={renaming} onChange={(e) => setRenaming(e.target.value)} maxLength={120} autoFocus />
          <button type="submit" disabled={!renaming.trim()}>{t("library.save")}</button>
        </form>
      )}
      <TagEditor
        tags={part.tags}
        onChange={(tags) =>
          library.setTags(id, tags).then(() => {
            setError(undefined);
            void reload();
          }, fail)
        }
      />
      {error && <p className="chat-note error">{error}</p>}

      {part.history.length > 1 && <VersionCompare part={part} />}

      <ol className="versions">
        {part.history.map((v) => (
          <VersionRow
            key={v.n}
            partId={id}
            v={v}
            {...(changes.has(v.n) ? { changes: changes.get(v.n)! } : {})}
            date={date(v.createdAt)}
            canOpen={canOpen}
            onOpen={() => onOpen(part, v.n)}
            {...(onShare ? { onShare: () => onShare(part, v.n) } : {})}
            onChanged={() => {
              void reload();
              onFeedback();
            }}
            onError={fail}
          />
        ))}
      </ol>
    </div>
  );
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState("");
  const [known, setKnown] = useState<string[]>([]);
  useEffect(() => {
    library.listParts().then((ps) => setKnown(allTags(ps)), () => {});
  }, []);
  const lower = tags.map((x) => x.toLocaleLowerCase());
  const suggestions = known.filter((k) => !lower.includes(k.toLocaleLowerCase()));

  function add() {
    const fresh = draft.split(",").map((x) => x.trim()).filter(Boolean);
    if (!fresh.length) return;
    // Reuse the spelling already in the library ("garten" → "Garten").
    const spelled = fresh.map((f) => known.find((k) => k.toLocaleLowerCase() === f.toLocaleLowerCase()) ?? f);
    setDraft("");
    onChange([...tags, ...spelled]);
  }

  return (
    <div className="tag-editor" data-testid="tag-editor">
      {tags.map((tag) => (
        <span key={tag} className="tag-chip on">
          {tag}
          <button className="tag-remove" aria-label={t("library.removeTag", { tag })} onClick={() => onChange(tags.filter((x) => x !== tag))}>
            ×
          </button>
        </span>
      ))}
      <form
        className="tag-add"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t("library.addTag")}
          aria-label={t("library.addTag")}
          list="library-tags"
          maxLength={30}
          enterKeyHint="done"
        />
        <datalist id="library-tags">
          {suggestions.map((k) => <option key={k} value={k} />)}
        </datalist>
        <button type="submit" disabled={!draft.trim()}>+</button>
      </form>
    </div>
  );
}

interface RowProps {
  partId: string;
  v: VersionSummary;
  /** What changed since the version before. */
  changes?: VersionChanges;
  date: string;
  canOpen: boolean;
  onOpen: () => void;
  onShare?: () => void;
  onChanged: () => void;
  onError: (e: Error) => void;
}

function VersionRow({ partId, v, changes, date, canOpen, onOpen, onShare, onChanged, onError }: RowProps) {
  const { t } = useTranslation();
  return (
    <li className="version" data-testid={`version-${v.n}`}>
      <div className="version-head">
        <Thumb id={partId} n={v.n} has={v.hasThumbnail} small />
        <div className="version-meta">
          <strong>v{v.n}</strong> <span className="muted small">{date}</span>
          <div className="small">
            {v.profileName}{" "}
            <span className={`badge ${{ none: "badge-warn", partial: "badge-info", full: "badge-ok" }[v.calibrated]}`}>
              {t(`profile.state.${v.calibrated}`)}
            </span>
          </div>
          {v.note && <div className="small">{v.note}</div>}
          {changes && (changes.changes.length > 0 || changes.codeChanged) && (
            <ul className="version-changes" data-testid={`changes-${v.n}`}>
              {changes.changes.map((c) => (
                <li key={c.label}>
                  {c.label} <span className="change-values">{c.from} → {c.to}</span>
                </li>
              ))}
              {changes.codeChanged && <li className="muted">{t("library.codeChanged")}</li>}
            </ul>
          )}
          {changes && changes.changes.length === 0 && !changes.codeChanged && <div className="muted small">{t("library.unchanged")}</div>}
        </div>
        <div className="version-actions">
          <button disabled={!canOpen} onClick={onOpen}>{t("library.open")}</button>
          {onShare && <button onClick={onShare} data-testid={`share-version-${v.n}`}>{t("shareLink.button")}</button>}
        </div>
      </div>

      {v.feedback.length > 0 && (
        <ul className="feedback">
          {v.feedback.map((f) => (
            <li key={f.id} className={`rating rating-${f.rating}`}>
              <RatingText f={f} />
              {f.note && <span className="muted"> – {f.note}</span>}
              <button className="link" aria-label={t("library.removeFeedback")} onClick={() => library.deleteFeedback(partId, f.id).then(onChanged, onError)}><Icon name="x" /></button>
            </li>
          ))}
        </ul>
      )}

      <RateVersion partId={partId} n={v.n} onSaved={onChanged} onError={onError} />
    </li>
  );
}
