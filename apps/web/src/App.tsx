import { errorText } from "./errorText";
import { SettingsDialog, type SettingsFocus } from "./components/SettingsDialog";
import { EDITION, STATIC, storageKey } from "./mode";
import { systemInfo, type SystemInfo } from "./system/api";
import {
  calibrationDefines,
  type CalibrationSetup,
  parseCustomizer,
  parseTranslations,
  nozzleOf,
  currentMaterial,
  findOwnMaterial,
  materialName,
  zipFiles,
  type FitProfile,
  type Material,
  type PrintSettings,
  applyValues,
  makerworldScad,
  readShareFile,
  shareFile,
  estimateFilament,
  estimatePrintTime,
  parsePrintSettings,
  setPrintSettings,
  toDefineArgs,
  toProfileScad,
  applySuggestion, withHistory,
  undoLastChange,
  DEFAULT_NOZZLE,
  type Nozzle,
  isGeneratedStlPart,
  joinMesh,
  newStlPart,
  addStlFeature,
  parseStl,
  read3mf,
  parseStlPart,
  splitMesh,
  stlPartCode,
  featureName,
  orientStlPart,
  type Mat3,
  type ScadValue,
  type StlFeature,
  type Model3mf,
  type RoundHole,
  type TriangleSoup,
  type StlHole,
  parseFitEchoes,
  printLine,
  probeCode,
  probeTag,
  TRACE_DEFINES,
  type FitUse,
} from "@partailor/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast, Toasts } from "./toast";
import { record, redo, startHistory, undo } from "./history";
import { useTranslation } from "react-i18next";
import calibrationScad from "@partailor/scad-lib/calibration.scad?raw";
import p2fLib from "@partailor/scad-lib/partailor.scad?raw";
import { CalibrationPanel } from "./components/CalibrationPanel";
import { ProbeList } from "./components/ProbeList";
import { ShareDialog } from "./components/ShareDialog";
import { currentValues, readShareHash, sharedPart, shareUrl, type SharedPart } from "./share/link";
import { TEMPLATES } from "./templates";
import { PlateBar } from "./components/PlateBar";
import { addToPlate, plateItems, setPlateView, usePlate, usePlateView, type PlatePrint } from "./plate/store";
import { buildPlate3mf, plateCount, plateLayout, platePositions } from "./plate/export";
import { calibrationState, mateFits, oversize, SPEED_FACTOR } from "@partailor/core";
import { usePrinterSpec } from "./printers";
import { adoptLegacyWatts, useCosts } from "./costs";
import { compareScadLibs, saveScadLib, usedScadLibs, useScadLibsRevision } from "./scadLibs";
import { isPhone } from "./phone";
import { explain } from "./editor/explain";
import { problemsOf } from "./editor/problems";
import { CodeEditor, type CodeEditorHandle } from "./components/CodeEditor";
import { DesignChat } from "./components/DesignChat";
import { LibraryPanel } from "./components/LibraryPanel";
import { TemplatePanel } from "./components/TemplatePanel";
import { wayBack } from "./part/lastGood";
import { isMissingCode, LogPanel } from "./components/LogPanel";
import { ParamPanel } from "./components/ParamPanel";
import { PrintPanel } from "./components/PrintPanel";
import { PartBar, type OpenPart } from "./components/PartBar";
import { ProfilePanel } from "./components/ProfilePanel";
import { Viewer } from "./components/Viewer";
import { FitCheck } from "./components/FitCheck";
import { ModelPick } from "./components/ModelPick";
import { useHoles } from "./viewer/useHoles";
import exampleBox from "@partailor/scad-lib/templates/sliding-lid-box.scad?raw";
import { useRender } from "./scad/useRender";
import { EMPTY_CHAT, loadChat, saveChat, settledChat, type ChatState } from "./design/chat";
import { loadDraft, saveDraft } from "./draft";
import { readText, writeText } from "./storage";
import { downloadBlob } from "./download";
import { BackupReminder } from "./components/BackupReminder";
import { SupportCard } from "./components/SupportCard";
import { noteDownload } from "./support";
import { makePieces } from "./library/batch";
import type { BatchState, BatchTrouble } from "./components/BatchBar";
import { filamentToRemember, followAms, lastFilament, printerState, rememberFilament, renameAmsMaterial, renameAmsPrinter, useAmsMaterial } from "./ams";
import { SafariHint } from "./components/SafariHint";
import { InAppWarning } from "./components/InAppWarning";
import { OutsideBanner } from "./components/OutsideBanner";
import { WhatsNewDialog } from "./components/WhatsNew";
import { UpdateReady } from "./components/UpdateReady";
import { markChangesSeen, unseenChanges } from "./changes";
import { HelpDialog } from "./components/Help";
import { Icon } from "./components/Icon";
import { HelpLink, OpenHelp } from "./help/HelpLink";
import type { HelpTarget } from "./help/articles";
import { pointAt } from "./help/pointAt";
import { LegalDialog, LegalLinks, useLegalPage } from "./components/Legal";
import { StartCard } from "./components/StartCard";
import { addDone, dismissWelcome, readDone, type StartStep, welcomeDue } from "./welcome";
import { noteSaved } from "./library/reminder";
import { requestPersistence } from "./system/device";
import { library, type Part } from "./library/api";
import { captureThumbnail } from "./library/thumbnail";
import { currentProfile, madeForOther, useFitSuggestion, useProfiles } from "./profiles";
import { printedProbe, probePrint, usePrintReminders } from "./part/reminders";
import { HoldCard } from "./components/HoldCard";
import { useHoldQuestion } from "./part/hold";
import { fitAlong, fitsAlong, usePiggybackPause } from "./part/piggyback";
import { PrintReminderCard } from "./components/PrintReminderCard";
import { RateVersion } from "./components/RateVersion";
import { buildExport, fileNameSuffix } from "./part/export";
import { fileName, fingerprintValues, hasWork, keepCompatible, partFingerprint } from "./part/values";
import { clearancesChanged, madeWith, partProfile } from "./part/profile";
import { fixed, plain } from "./num";
import { feedbackUrl } from "./beta";

type Pane = "chat" | "templates" | "library" | "code";
const PANES: Pane[] = ["chat", "templates", "library", "code"];
/** Icons for the phone bar. */
const NAV_ICONS = { adjust: "sliders", chat: "chat", templates: "grid", library: "library" } as const;

/** What a part can start from without anything to lose. */
const STARTING_CODES = [exampleBox, ...TEMPLATES.map((tpl) => tpl.code)];

export function App() {
  const { t, i18n } = useTranslation();
  const [draft] = useState(loadDraft);
  const [code, setCode] = useState(() => draft?.code ?? exampleBox);
  const params = useMemo(() => parseCustomizer(code), [code]);
  const paramTr = useMemo(() => parseTranslations(code, i18n.language), [code, i18n.language]);
  const [values, setValues] = useState<Record<string, ScadValue>>(() => keepCompatible(params, draft?.values ?? {}));
  /** Open settings, `"costs"` scrolled to the print costs. */
  const [settingsOpen, setSettingsOpen] = useState<boolean | SettingsFocus>(false);
  /** Open help, a string at that article. */
  const [helpOpen, setHelpOpen] = useState<boolean | string>(false);
  const [news, setNews] = useState(() => unseenChanges());
  const [welcome, setWelcome] = useState(welcomeDue);
  const closeWelcome = () => {
    dismissWelcome();
    setWelcome(false);
  };
  const [sysInfo, setSysInfo] = useState<SystemInfo>();
  const [legalPage, setLegalPage] = useLegalPage();
  useEffect(() => {
    if (!STATIC) systemInfo().then(setSysInfo, () => {});
  }, []);
  const [pane, setPane] = useState<Pane | null>(() => {
    const p = readText(storageKey("pane"));
    // First visit: the templates on a computer, as the AI needs a key first; on a phone "Adjust", which shows the
    // model and its sliders.
    return p === null ? (isPhone() ? null : "templates") : PANES.includes(p as Pane) ? (p as Pane) : null;
  });
  const [chat, setChat] = useState<ChatState>(loadChat);
  const [chatBusy, setChatBusy] = useState(false);
  const [openPart, setOpenPart] = useState<OpenPart | null>(draft?.openPart ?? null);
  const [libraryRevision, setLibraryRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  /** Template the current unsaved part started from; names it when it is saved on export. */
  const [templateId, setTemplateId] = useState<string>();
  /** File name of an imported part; names it when it is saved on export. */
  const [importName, setImportName] = useState<string>();
  const [importError, setImportError] = useState<string>();
  /** The objects of an imported 3MF, while one is chosen. */
  const [pickModel, setPickModel] = useState<Model3mf[]>();
  /** A note on an imported STL, e.g. that it is not closed. */
  const [importNote, setImportNote] = useState<{ text: string; warn: boolean }>();
  const importRef = useRef<HTMLInputElement>(null);
  /** Bumped when another part is loaded, so the 3D view returns to its default angle. */
  const [viewKey, setViewKey] = useState(0);
  /** Set when an export saved the part, until the part changes again. */
  const [exportSaved, setExportSaved] = useState<{ name: string; n: number; fingerprint: string }>();
  const [saveError, setSaveError] = useState<string>();
  const canvasRef = useRef<HTMLCanvasElement>(undefined);
  const { profile: ownProfile, start: profileStart, saved: profileSaved, profiles, printer, setPrinter, savedPrinters, nozzle, setNozzle, material, ownMaterial, setMaterial, ownMaterials, renameMaterial, saveProfile, resetProfile, renamePrinter, store: profileStore, error: profileError } = useProfiles();
  const [calibration, setCalibration] = useState<CalibrationSetup>();
  /** What the part is made with: the current profile, or the clearances of an older version when asked for. */
  const profile = useMemo(() => (calibration ? ownProfile : partProfile(openPart, ownProfile)), [calibration, openPart, ownProfile]);
  useAmsMaterial(printer, { material, ...(ownMaterial === undefined ? {} : { ownMaterial }) }, setMaterial, (m, label) => toast(t("ams.switched", { material: m, filament: label })));
  /** A material picked by hand; when the AMS stands for another one, it can be remembered for that filament. */
  function pickMaterial(m: Material, own?: string) {
    setMaterial(m, own);
    const answer = lastFilament();
    const choice = { material: m, ...(own === undefined ? {} : { ownMaterial: own }) };
    const loaded = answer?.available ? filamentToRemember(answer.active, choice, followAms()) : undefined;
    if (loaded === undefined) return;
    const name = materialName(choice);
    toast(t("ams.always", { material: name, filament: loaded }), () => {
      rememberFilament(printer, loaded, name).then(() => toast(t("ams.remembered", { material: name, filament: loaded })), (e: unknown) => toast(errorText(e)));
    }, t("ams.alwaysYes"));
  }
  const profileScad = useMemo(() => toProfileScad(profile), [profile]);

  useEffect(() => void writeText(storageKey("pane"), pane ?? ""), [pane]);
  useEffect(() => saveChat(chat), [chat]);

  // Keep user-set values that still fit the (possibly edited) parameter list.
  useEffect(() => {
    setValues((prev) => {
      const next = keepCompatible(params, prev);
      return fingerprintValues(next) === fingerprintValues(prev) ? prev : next;
    });
  }, [params]);

  // Undo and redo for the parameter values; another part starts a fresh history.
  const history = useRef(startHistory(values));
  const restoring = useRef(false);
  const [, setHistoryRevision] = useState(0);
  useEffect(() => {
    if (restoring.current) {
      restoring.current = false;
      return;
    }
    const next = record(history.current, values, Date.now(), (a, b) => fingerprintValues(a) === fingerprintValues(b));
    if (next !== history.current) {
      history.current = next;
      setHistoryRevision((r) => r + 1);
    }
  }, [values]);
  const step = (move: typeof undo) => {
    const next = move(history.current);
    if (next === history.current) return;
    history.current = next;
    restoring.current = true;
    setValues(next.present);
    setHistoryRevision((r) => r + 1);
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (!(e.metaKey || e.ctrlKey) || (key !== "z" && !(key === "y" && e.ctrlKey))) return;
      // Text fields and the code editor keep their own undo.
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], .cm-editor")) return;
      e.preventDefault();
      step(e.shiftKey || key === "y" ? redo : undo);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const { suggestion, dismiss: dismissSuggestion, rated: ratedPrints, ratings, counts: ratedCounts, probes: ratedProbes, holds } = useFitSuggestion(ownProfile, profileStore, libraryRevision);
  const reminders = usePrintReminders(printer, printerState(), () => setLibraryRevision((r) => r + 1));
  const everyProfile = useMemo(() => [...Object.values(profiles).filter((p) => p.id !== ownProfile.id), ownProfile], [profiles, ownProfile]);
  const hold = useHoldQuestion(everyProfile, profileStore === "library", libraryRevision);
  const { due: piggybackDue, exported: notePrintExport } = usePiggybackPause();
  /** The offered test piece was ticked. */
  const [alongTicked, setAlongTicked] = useState(false);
  /** Parts being made from the library, and what did not work the last time. */
  const [batch, setBatch] = useState<BatchState>();
  const [batchTrouble, setBatchTrouble] = useState<BatchTrouble>();
  const batchCancelled = useRef(false);
  const [thanks, setThanks] = useState(false);
  /** The 3D view over the whole screen, with its tools and the size, but without the panels. */
  const [fullscreen, setFullscreen] = useState(false);
  // The sticky export bar's height: fields reached with Tab stop above it (scroll-padding in styles.css).
  const exportObserver = useRef<ResizeObserver>(undefined);
  const exportRef = useCallback((el: HTMLDivElement | null) => {
    exportObserver.current?.disconnect();
    if (!el || typeof ResizeObserver === "undefined") return;
    exportObserver.current = new ResizeObserver(() => document.documentElement.style.setProperty("--export-h", `${Math.round(el.offsetHeight)}px`));
    exportObserver.current.observe(el);
  }, []);
  // The phone's bottom bar: its real height (safe area included) lets the export row sit right on top of it.
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const measure = () => {
      const h = nav.getBoundingClientRect().height;
      if (h > 0) root.style.setProperty("--nav-real", `${h}px`);
      else root.style.removeProperty("--nav-real");
    };
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    measure();
    return () => {
      ro.disconnect();
      root.style.removeProperty("--nav-real");
    };
  }, []);
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setFullscreen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);
  useEffect(() => {
    if (!thanks) return;
    const timer = setTimeout(() => setThanks(false), 8000);
    return () => clearTimeout(timer);
  }, [thanks]);
  /** Feedback was saved for a part: its reminder is answered, and the profile suggestion may change. */
  const onRated = (partId: string, n: number) => {
    reminders.forget(partId, n);
    rated();
  };
  const rated = () => {
    setLibraryRevision((r) => r + 1);
    setThanks(true);
    if (welcome) closeWelcome();
    toast(t("toast.rated"));
  };

  const removeProbe = (id: string) =>
    void library.deleteProbeRating(id).then(
      () => setLibraryRevision((r) => r + 1),
      (e: unknown) => toast(errorText(e)),
    );

  const fingerprint = useMemo(() => partFingerprint(code, values, ownMaterial ?? material), [code, values, material, ownMaterial]);
  const dirty = !!openPart && openPart.saved !== fingerprint;
  // While the profiles load, the starting values stand in for them.
  const otherClearances = profileStore !== "loading" && clearancesChanged(openPart, profile, code);

  async function savePart(target: { name: string; note?: string } | { note: string }): Promise<OpenPart | undefined> {
    setSaving(true);
    setSaveError(undefined);
    const thumbnail = rendered?.result.ok ? captureThumbnail(canvasRef.current) : undefined;
    const version = {
      code,
      values,
      profile,
      chat: settledChat(chat),
      ...(thumbnail ? { thumbnail } : {}),
      ...(target.note ? { note: target.note } : {}),
    };
    try {
      let next: OpenPart | undefined;
      if ("name" in target) {
        const r = await library.createPart(target.name, version);
        next = { id: r.id, name: target.name, n: r.n, saved: fingerprint, madeWith: madeWith(profile), ...(openPart?.asMade ? { asMade: true } : {}) };
      } else if (openPart) {
        const n = await library.addVersion(openPart.id, version);
        if (n === undefined) throw new Error(t("library.missing"));
        next = { ...openPart, n, saved: fingerprint, madeWith: madeWith(profile) };
      }
      if (next) {
        setOpenPart(next);
        toast("name" in target ? t("toast.partSaved") : t("toast.versionSaved", { n: next.n }));
      }
      if (next && library.kind === "browser") {
        noteSaved();
        // Ask the browser to keep the library now that there is something to keep (Firefox asks the user).
        void requestPersistence();
      }
      setTemplateId(undefined);
      setLibraryRevision((r) => r + 1);
      return next;
    } catch (e) {
      setSaveError(errorText(e));
      return undefined;
    } finally {
      setSaving(false);
    }
  }

  /** On a phone the panes cover the model: close them and go to the top, where the part is. */
  function showPart() {
    if (!isPhone()) return;
    setPane(null);
    window.scrollTo({ top: 0 });
  }

  const discardOk = () => !dirty || window.confirm(t("part.confirmDiscard"));

  /** The part as it is now, to come back to after switching to another one. */
  const currentPart = () => ({ code, values, openPart, chat: settledChat(chat), templateId, importName, importNote, material, ownMaterial, printer, nozzle, history: history.current });
  const chatBusyRef = useRef(chatBusy);
  chatBusyRef.current = chatBusy;
  const undoRef = useRef<(part: ReturnType<typeof currentPart>) => void>(undefined);
  undoRef.current = (part) => {
    // The AI is already at work on the part shown now.
    if (chatBusyRef.current) return toast(t("part.undoBusy"));
    switchPart({ ...part, openPart: part.openPart ?? undefined });
    setImportNote(part.importNote);
    setMaterial(part.material, part.ownMaterial);
    setPrinter(part.printer);
    setNozzle(part.nozzle, part.printer);
    history.current = part.history;
    showPart();
  };
  /** Before another part takes over: unsaved work can be brought back for some seconds. */
  function offerUndo() {
    if (openPart ? !dirty : !hasWork({ code, values, params, talked: chat.entries.length > 0 }, STARTING_CODES)) return;
    const part = currentPart();
    toast(t("part.replaced"), () => undoRef.current?.(part), t("part.undo"));
  }

  /**
   * Shows another part and clears what belonged to the previous one. Without `code` the editor keeps its
   * code and values (a new part from the current one).
   */
  function switchPart(next: { code?: string; values?: Record<string, ScadValue>; openPart?: OpenPart; chat?: ChatState; templateId?: string; importName?: string }) {
    offerUndo();
    setOpenPart(next.openPart ?? null);
    setChat(next.chat ?? EMPTY_CHAT);
    setTemplateId(next.templateId);
    setImportName(next.importName);
    setImportNote(undefined);
    setSaveError(undefined);
    if (next.code === undefined) return;
    setCalibration(undefined);
    // An open plate would cover the new part.
    setPlateView({ open: false });
    setLastGood(undefined);
    setCode(next.code);
    setValues(next.values ?? {});
    history.current = startHistory(next.values ?? {});
    restoring.current = true;
    setViewKey((k) => k + 1);
  }

  async function openVersion(part: Part, n: number) {
    if (!discardOk()) return;
    try {
      const v = await library.getVersion(part.id, n);
      if (!v) throw new Error(t("library.missing"));
      const nextValues = keepCompatible(parseCustomizer(v.code), v.values as Record<string, ScadValue>);
      const today = v.profile ? currentMaterial(v.profile, Object.values(profiles), ownMaterials) : { material: v.material };
      setMaterial(today.material, today.ownMaterial);
      const other = v.profile && madeForOther(v.profile, Object.values(profiles), printer, nozzle);
      if (other) {
        const label = (name: string, n: Nozzle) => (other.nozzle === nozzle ? name : `${name} (${fixed(n, 1)} mm)`);
        toast(t("part.otherPrinter", { saved: label(other.printer, other.nozzle), printer: label(printer, nozzle) }), () => {
          setPrinter(other.printer);
          setNozzle(other.nozzle, other.printer);
        });
      }
      switchPart({
        code: v.code,
        values: nextValues,
        chat: v.chat ? settledChat(v.chat as ChatState) : undefined,
        openPart: { id: part.id, name: part.name, n, saved: partFingerprint(v.code, nextValues, materialName(today)), ...(v.profile ? { madeWith: madeWith(v.profile) } : {}) },
      });
      showPart();
    } catch (e) {
      setSaveError(errorText(e));
    }
  }

  // Share links: the part travels in the URL after "#".
  const [sharing, setSharing] = useState<{ url: string; title: string; libraries: string[] }>();
  const openShare = async (part: SharedPart, title: string) => {
    const libraries = (await usedScadLibs(part.code ?? "")).map((l) => l.name);
    setSharing({ url: shareUrl(window.location, part, STATIC ? undefined : __SHARE_BASE__ || undefined), title, libraries });
  };
  function shareCurrent() {
    const name = openPart?.name ?? autoName();
    void openShare(sharedPart(code, values, TEMPLATES, openPart?.name ?? importName), name);
  }
  async function shareVersion(part: Part, n: number) {
    try {
      const v = await library.getVersion(part.id, n);
      if (!v) throw new Error(t("library.missing"));
      await openShare(sharedPart(v.code, v.values as Record<string, ScadValue>, TEMPLATES, part.name), part.name);
    } catch (e) {
      toast(errorText(e));
    }
  }
  function openSharedLink() {
    if (!window.location.hash.startsWith("#p=")) return;
    const shared = readShareHash(window.location.hash);
    window.history.replaceState(null, "", window.location.pathname + window.location.search);
    if (!shared) return toast(t("shareLink.broken"));
    const tpl = shared.template ? TEMPLATES.find((x) => x.id === shared.template) : undefined;
    if (shared.template && !tpl) return toast(t("shareLink.unknownTemplate"));
    if (!discardOk()) return;
    const nextCode = tpl ? tpl.code : shared.code!;
    const nextValues = keepCompatible(parseCustomizer(nextCode), tpl ? currentValues(tpl.id, shared.values) : shared.values);
    switchPart({ code: nextCode, values: nextValues, ...(tpl ? { templateId: tpl.id } : shared.name ? { importName: shared.name } : {}) });
    showPart();
    toast(t("shareLink.opened"));
  }
  const openSharedRef = useRef(openSharedLink);
  openSharedRef.current = openSharedLink;
  useEffect(() => {
    const onHash = () => openSharedRef.current();
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  /** Starts a new, unsaved part from a template. */
  function startFromTemplate(templateId: string, templateCode: string) {
    if (!discardOk()) return;
    switchPart({ code: templateCode, templateId });
    showPart();
  }

  /** Offers the libraries that came with a part; those already there stay as they are. */
  async function importLibraries(found: NonNullable<ReturnType<typeof readShareFile>["libraries"]>) {
    const { missing, different } = await compareScadLibs(found);
    if (missing.length && window.confirm(t("scadLibs.importAsk", { names: missing.map((l) => l.name).join(", ") }))) for (const lib of missing) await saveScadLib({ ...lib, ai: false });
    if (different.length) toast(t("scadLibs.importKept", { names: different.join(", ") }));
  }

  /** Opens a mesh from a file as an adapted STL. */
  function openMesh(name: string, mesh: TriangleSoup, skipped = 0) {
    let made: ReturnType<typeof newStlPart>;
    try {
      made = newStlPart(name, mesh);
    } catch (e) {
      const why = (e as Error).message;
      throw new Error(["too_big", "empty"].includes(why) ? `stl_${why}` : "stl_invalid");
    }
    if (!discardOk()) return;
    switchPart({ code: made.code, importName: name });
    const notes = [t(made.openEdges ? "stl.open" : "stl.imported", { count: made.openEdges || made.triangles }), ...(skipped ? [t("stl.skipped", { count: skipped })] : [])];
    setImportNote({ text: notes.join(" "), warn: made.openEdges > 0 || skipped > 0 });
    showPart();
  }
  const importFailed = (e: unknown) => {
    const code = (e as Error).message;
    setImportError(t(["no_scad", "not_zip", "not_text", "stl_too_big", "stl_empty", "stl_invalid", "m3mf_empty", "m3mf_invalid"].includes(code) ? `share.error.${code}` : "share.error.other"));
  };

  /** Opens a .scad file or a zip holding one as a new, unsaved part; an .stl or .3mf file becomes an adapted STL. */
  async function importFile(file: File) {
    setImportError(undefined);
    setImportNote(undefined);
    try {
      if (/\.stl$/i.test(file.name)) {
        let mesh: TriangleSoup;
        try {
          mesh = parseStl(new Uint8Array(await file.arrayBuffer()));
        } catch {
          throw new Error("stl_invalid");
        }
        return openMesh(file.name.replace(/\.stl$/i, ""), mesh);
      }
      if (/\.3mf$/i.test(file.name)) {
        let models: Model3mf[];
        try {
          models = read3mf(new Uint8Array(await file.arrayBuffer()));
        } catch (e) {
          const why = (e as Error).message;
          throw new Error(why === "too_big" ? "stl_too_big" : why === "empty" ? "m3mf_empty" : "m3mf_invalid");
        }
        if (models.length > 1) setPickModel(models);
        else openMesh(file.name.replace(/(\.gcode)?\.3mf$/i, ""), models[0]!.mesh, models[0]!.skipped);
        return;
      }
      const part = readShareFile(file.name, new Uint8Array(await file.arrayBuffer()));
      if (!discardOk()) return;
      if (part.libraries) await importLibraries(part.libraries);
      switchPart({ code: part.code, importName: part.name });
      showPart();
    } catch (e) {
      importFailed(e);
    } finally {
      if (importRef.current) importRef.current.value = "";
    }
  }

  /** Downloads the code with the current slider values; with the library and profile as a zip if it uses them. */
  async function exportFile() {
    const withValues = applyValues(code, params, effectiveValues);
    const file = shareFile(fileName(openPart?.name ?? autoName()), withValues, { lib: p2fLib, profile: profileScad }, await usedScadLibs(code));
    const blob = new Blob([file.data as BlobPart], { type: file.kind === "zip" ? "application/zip" : "text/plain" });
    downloadBlob(blob, file.name);
  }

  /** One self-contained .scad for MakerWorld's customizer: library built in, generic fits with a tighter/looser choice. */
  async function exportMakerworld() {
    try {
      const own = await usedScadLibs(code);
      if (own.length && !window.confirm(t("scadLibs.notOnMakerworld", { names: own.map((l) => l.name).join(", ") }))) return;
      const scad = makerworldScad(applyValues(code, params, effectiveValues), p2fLib, { material: profile.material });
      downloadBlob(new Blob([scad], { type: "text/plain" }), `${fileName(openPart?.name ?? autoName())}-makerworld.scad`);
      toast(t("share.makerworldDone"));
    } catch (e) {
      const m = /^makerworld_param:(.+)$/.exec((e as Error).message);
      toast(m ? t("share.makerworldTaken", { names: m[1] }) : t("share.error.other"));
    }
  }

  const newPart = () => discardOk() && switchPart({});

  const defines = useMemo(() => toDefineArgs(params, values), [params, values]);

  // An adapted STL: features are added by tapping the model, as long as the code is the generated one.
  const stlPart = useMemo(() => parseStlPart(code), [code]);
  const stlEditable = useMemo(() => !!stlPart && isGeneratedStlPart(code), [stlPart, code]);
  const editCode = useMemo(() => splitMesh(code), [code]);
  const setStlFeatures = (features: StlFeature[]) => stlPart && setCode(stlPartCode({ ...stlPart, features }));
  /** The round holes the imported model has, and those the fit check marks in the 3D view. */
  const modelHoles = useHoles(stlEditable ? stlPart?.mesh : undefined);
  const [markedHoles, setMarkedHoles] = useState<RoundHole[]>();
  const addFeature = (f: Omit<StlFeature, "n" | "sizes">) => {
    if (!stlPart) return;
    const features = addStlFeature(stlPart.features, f);
    // A removed one of the same name may have left its slider values behind.
    const old = `${featureName(features.at(-1)!)}_`;
    setValues((prev) => (Object.keys(prev).some((k) => k.startsWith(old)) ? Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(old))) : prev));
    setStlFeatures(features);
  };
  const removeFeature = (f: StlFeature) => stlPart && setStlFeatures(stlPart.features.filter((x) => x !== f));
  const featureTools = stlPart
    ? {
        list: stlPart.features,
        editable: stlEditable,
        onAdd: addFeature,
        holes: modelHoles,
        marked: markedHoles,
        onMoreHoles: (f: StlFeature, holes: StlHole[]) => setStlFeatures(stlPart.features.map((x) => (x === f && x.holes ? { ...x, holes: [...x.holes, ...holes] } : x))),
        onRemove: removeFeature,
        onOrient: (m: Mat3) => {
          // Positions moved with the sliders turn too: they go into the features, and the sliders start over.
          const moved = stlPart.features.map((f) => {
            if (f.holes) return f; // holes of the model stay where they are in it
            const name = featureName(f);
            const at = (axis: "x" | "y" | "z", i: number) => {
              const v = values[`${name}_${axis}`];
              return typeof v === "number" ? v : f.pos[i]!;
            };
            return { ...f, pos: [at("x", 0), at("y", 1), at("z", 2)] as StlFeature["pos"] };
          });
          setCode(stlPartCode(orientStlPart({ ...stlPart, features: moved }, m)));
          const names = new Set(stlPart.features.flatMap((f) => ["x", "y", "z"].map((a) => `${featureName(f)}_${a}`)));
          setValues((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !names.has(k))));
        },
      }
    : undefined;

  // In calibration mode the test piece is rendered instead of the part.
  const libs = useScadLibsRevision(code);
  const source = useMemo(() => {
    // The fit trace tells which fits the part uses, for its test pieces.
    if (!calibration) return { code, defines: [...defines, ...TRACE_DEFINES], libs };
    try {
      return { code: calibrationScad, defines: calibrationDefines(calibration) };
    } catch {
      return undefined; // e.g. a half-typed diameter
    }
  }, [calibration, code, defines, libs]);
  const { rendered, busy, status, engineError, renderOnce, dropOnce, whenRendered, slow, stopped, stop, again } = useRender(source, profileScad);
  // What rendered last without errors, to go back to when a change breaks the part.
  const [lastGood, setLastGood] = useState(draft?.good);
  useEffect(() => saveDraft({ code, values, openPart, ...(lastGood ? { good: lastGood } : {}) }), [code, values, openPart, lastGood]);
  const rendersFine = !calibration && !!rendered && rendered.source === source && rendered.result.ok && rendered.result.errors.length === 0;
  useEffect(() => {
    if (rendersFine) setLastGood({ code, values });
  }, [rendersFine, code, values]);
  // While the plate bar is open, the 3D view shows the plate as it goes into the 3MF.
  const plate = usePlate();
  const plateView = usePlateView();
  const printerSpec = usePrinterSpec(printer);
  /** g/cm³ entered for an own material. */
  const density = (p: FitProfile) => findOwnMaterial(ownMaterials, p.ownMaterial)?.density;
  const costs = useCosts();
  // The power from the old browser-only cost settings goes to the printer in use, once the costs were moved.
  useEffect(() => {
    if (costs.updatedAt) void adoptLegacyWatts(printer);
  }, [costs.updatedAt, printer]);
  const bed = printerSpec.volume;
  const platePreview = useMemo(() => {
    if (!plateView.open || plate.length === 0 || calibration) return undefined;
    const layout = plateLayout(plate, bed, printerSpec.name);
    const shown = Math.min(plateView.plate, layout.plates - 1);
    const positions = platePositions(layout, shown);
    let top = 0;
    for (let i = 2; i < positions.length; i += 3) top = Math.max(top, positions[i]!);
    const bbox = { min: [0, 0, 0] as [number, number, number], max: [bed[0], bed[1], top] as [number, number, number], size: [bed[0], bed[1], top] as [number, number, number] };
    return { positions, bbox, shown, plates: layout.plates };
  }, [plate, plateView, calibration, bed, printerSpec.name]);
  const fits = useMemo(() => (calibration || !rendered?.result ? [] : parseFitEchoes(rendered.result.echoes)), [rendered, calibration]);

  const lastRender = useMemo(
    () =>
      rendered?.code !== undefined && !calibration
        ? {
            // Without an imported mesh, as the chat sees the code.
            code: splitMesh(rendered.code).code,
            ok: rendered.result.ok,
            errors: rendered.result.errors,
            warnings: rendered.result.warnings,
            ...(rendered.result.ok && rendered.bbox ? { size: rendered.bbox.size } : {}),
          }
        : undefined,
    [rendered, calibration],
  );

  const print = useMemo(() => parsePrintSettings(code, nozzle), [code, nozzle]);
  const filament = useMemo(
    () => (rendered?.result.ok && rendered.positions ? estimateFilament(rendered.positions, print.settings, profile.material, nozzle, density(profile)) : undefined),
    [rendered, print.settings, profile, nozzle, ownMaterials],
  );

  const printTime = filament && rendered?.bbox ? estimatePrintTime(filament, print.settings, rendered.bbox.size[2], SPEED_FACTOR[printerSpec.speed], nozzle) : undefined;
  // A part larger than the chosen printer's build volume: say so under the preview (export stays possible).
  const tooBig = !calibration && rendered?.result.ok && rendered.bbox ? oversize(rendered.bbox.size, bed) : [];

  const effectiveValues = Object.fromEntries(params.map((p) => [p.name, values[p.name] ?? p.default]));

  /** Name for a part saved on export: the template's, else the start of the first request, else the date. */
  function autoName(): string {
    if (templateId) return t(`templates.items.${templateId}.name`);
    if (importName) return importName;
    const first = chat.entries.find((e) => e.role === "user")?.text.trim().replace(/\s+/g, " ");
    if (first) return first.length <= 40 ? first : `${first.slice(0, 40).replace(/\s+\S*$/, "")}…`;
    return t("part.autoName", { date: new Date().toLocaleDateString(i18n.language) });
  }

  /** The current model for an export: waits for a render still under way. One export at a time. */
  const exporting = useRef(false);
  async function withModel(use: (stl: Parameters<typeof buildExport>[0]["stl"], positions: Float32Array) => Promise<void>) {
    if (exporting.current) return;
    exporting.current = true;
    try {
      const fresh = rendered && rendered.source === source && rendered.profileScad === profileScad;
      const model = fresh ? rendered : await whenRendered();
      // The library's preview is a picture of the 3D view: let it draw the new model first.
      if (!fresh) await new Promise((go) => setTimeout(go, 100));
      if (model?.result.ok && model.result.stl && model.positions) await use(model.result.stl, model.positions);
    } finally {
      exporting.current = false;
    }
  }

  /** The test piece offered with this part, if one is worth it now. A part shown with its old clearances says nothing about today's. */
  const along = useMemo(() => {
    if (!piggybackDue || calibration || profileStore !== "library" || profile !== ownProfile || !rendered?.result.ok || !rendered.positions) return undefined;
    return fitsAlong(rendered.positions, bed, printerSpec.name) ? fitAlong(profile, ratings, fits, reminders.list, Date.now()) : undefined;
  }, [piggybackDue, calibration, profileStore, profile, ownProfile, rendered, bed, printerSpec.name, ratings, fits, reminders.list]);
  /** An export for printing: renders the offered test piece if it was ticked, and starts the pause until the next offer. */
  async function takeAlong() {
    const piece = along && alongTicked ? await renderProbe(along) : undefined;
    notePrintExport(!!along);
    setAlongTicked(false);
    return piece && { ...piece, name: `${t("probe.file")} ${probeTag(along!, t(`fit.${along!.fit}`))}`, print: printOf(along!) };
  }

  const download = (kind: "stl" | "3mf") => withModel((stl, positions) => exportModel(kind, stl, positions));

  /**
   * The library version of the part as it is, saved first when it changed since: what gets printed must be there to be
   * rated. Undefined when it could not be saved; `now` tells that this call saved it.
   */
  async function printedVersion(note: string): Promise<(PlatePrint & { now: boolean }) | undefined> {
    if (saving || (openPart && !dirty && !otherClearances)) return openPart ? { partId: openPart.id, n: openPart.n, name: openPart.name, now: false } : undefined;
    const saved = await savePart(openPart ? { note } : { name: autoName(), note });
    return saved && { partId: saved.id, n: saved.n, name: saved.name, now: true };
  }

  async function exportModel(kind: "stl" | "3mf", stl: Parameters<typeof buildExport>[0]["stl"], positions: Float32Array) {
    // Save before the download starts: on iOS the download sheet cancels requests still running ("Load failed").
    const name = openPart?.name ?? autoName();
    const printed = calibration ? undefined : await printedVersion(t("part.exportNote", { kind: kind.toUpperCase() }));
    if (printed) {
      if (printed.now) setExportSaved({ name: printed.name, n: printed.n, fingerprint });
    }
    const piece = kind === "3mf" && !calibration ? await takeAlong() : undefined;
    const prints = [...(printed ? [printed] : []), ...(piece ? [piece.print] : [])];
    if (prints.length) reminders.remember(prints);
    // The file carries the number the library gave; not in the library, a number would name another design.
    const target = calibration ? undefined : printed ? { name: printed.name, n: printed.n } : { name };
    const file = buildExport({
      kind,
      stl,
      positions,
      ...(calibration ? { calibration } : {}),
      ...(target ? { target } : {}),
      profile,
      settings: print.settings,
      values: effectiveValues,
      code,
      suffix: fileNameSuffix(code, effectiveValues, paramTr),
      bodyLabel: (n) => t("export.body", { n }),
      ...(piece ? { along: { name: piece.name, positions: piece.positions, bed, printer: printerSpec.name } } : {}),
    });
    downloadBlob(file.blob, file.name);
    toast(t("toast.download", { kind: kind.toUpperCase() }));
    if (!calibration) noteDownload();
  }

  /** Takes back the last calibration or applied suggestion. */
  const undoProfile = () =>
    void saveProfile((current) => {
      const back = current.history?.at(-1)?.at === ownProfile.history?.at(-1)?.at ? undoLastChange(current) : undefined;
      if (!back) throw new Error(t("profile.changedElsewhere"));
      return back;
    }).then(() => toast(t("profile.undone")), (e: unknown) => toast(errorText(e)));
  const startOver = () => {
    if (!window.confirm(t("profile.resetConfirm", { printer, material: nozzle === DEFAULT_NOZZLE ? materialName(ownProfile) : `${materialName(ownProfile)} (${fixed(nozzle, 1)} mm)` }))) return;
    resetProfile().then(() => toast(t("profile.resetDone")), (e: unknown) => toast(errorText(e)));
  };

  const canExport = !!rendered?.result.ok && !stopped;
  const size = rendered?.bbox?.size;
  const shownPane = calibration ? null : pane;
  /** The pane toggles and the phone bar stay visible while calibrating; using them returns to the part. */
  const leaveCalibration = (p: Pane | null) => {
    setCalibration(undefined);
    setPane(p);
    if (isPhone()) window.scrollTo({ top: 0 });
  };
  const errors = rendered?.result.errors.length ?? 0;
  const problems = useMemo(() => problemsOf(rendered?.result.errors ?? [], rendered?.result.warnings ?? [], rendered?.code ?? ""), [rendered]);
  const explained = useMemo(() => problems.map((p) => ({ ...p, text: explain(p.text, t) })), [problems, t]);
  const editorRef = useRef<CodeEditorHandle>(null);
  /** Line to show in the code editor once it is there. */
  const [goToLine, setGoToLine] = useState<{ line: number }>();
  /** Opens the code at the first line with a problem. */
  function showProblem() {
    const line = problems.find((p) => p.line !== undefined && (p.severity === "error" || isMissingCode(p.text)))?.line;
    setGoToLine(line === undefined ? undefined : { line });
    setPane("code");
  }
  const missingCode = !!rendered?.result.warnings.some(isMissingCode);
  /** Renders the test piece for one fit; undefined (with a message) if that fails. */
  async function renderProbe(u: FitUse) {
    const probe = probeCode(u, printLine(print.settings));
    const result = await renderOnce(probe);
    if (!result?.ok || !result.stl) {
      toast(t("probe.failed"));
      return undefined;
    }
    return { code: probe, stl: result.stl, positions: parseStl(result.stl).positions };
  }

  /** What a test piece made now is, for its rating. Without a library there is nowhere to keep one. */
  const printOf = (u: FitUse) => probePrint(profile.id, u, mateFits(profile, u.mate)[u.fit]);
  const canRate = profileStore === "library";

  async function downloadProbe(u: FitUse) {
    const probe = await renderProbe(u);
    if (!probe) return;
    const file = buildExport({
      kind: "3mf",
      stl: probe.stl,
      positions: probe.positions,
      title: `${fileName(openPart?.name ?? autoName())}_${t("probe.file")}_${probeTag(u, fileName(t(`fit.${u.fit}`)))}`,
      profile,
      settings: print.settings,
      values: {},
      code: probe.code,
      bodyLabel: (n) => t("export.body", { n }),
    });
    if (canRate) reminders.remember([printOf(u)]);
    downloadBlob(file.blob, file.name);
    toast(t("probe.started"));
  }

  /** Several test pieces as one 3MF, side by side on the plate. */
  async function downloadProbes(uses: FitUse[]) {
    const made: { use: FitUse; name: string; positions: Float32Array }[] = [];
    for (const use of uses) {
      const probe = await renderProbe(use);
      if (probe) made.push({ use, name: `${t("probe.file")} ${probeTag(use, t(`fit.${use.fit}`))}`, positions: probe.positions });
    }
    if (made.length === 0) return;
    const title = `${fileName(openPart?.name ?? autoName())}_${t("probe.fileAll")}`;
    const items = made.map(({ name, positions }, i) => ({ id: String(i), name, count: 1, positions, settings: print.settings, material, grams: 0 }));
    const { blob } = buildPlate3mf(items, title, bed, printerSpec.name);
    if (canRate) reminders.remember(made.map(({ use }) => printOf(use)));
    downloadBlob(blob, `${title}.3mf`);
    toast(t("probe.startedAll", { count: made.length }));
  }

  /** Puts the part on the plate; like a download, that saves it. */
  async function partOnPlate(positions: Float32Array) {
    const name = openPart?.name ?? autoName();
    const source = await printedVersion(t("part.plateNote"));
    const piece = await takeAlong();
    if (piece) await layOnPlate(piece.name, piece.positions, print.settings, profile, piece.print);
    await putOnPlate(source ? `${source.name} v${source.n}` : name, positions, source && { partId: source.partId, n: source.n, name: source.name });
  }

  async function putOnPlate(name: string, positions: Float32Array, source?: PlatePrint) {
    await layOnPlate(name, positions, print.settings, profile, source);
    toast(t("plate.added", { count: plateCount(plateItems()) }), showPlate);
  }

  const layOnPlate = (name: string, positions: Float32Array, settings: PrintSettings, p: FitProfile, source?: PlatePrint) =>
    addToPlate({ name, positions, ...(source ? { source } : {}), settings, material: p.material, ...(p.ownMaterial === undefined ? {} : { ownMaterial: p.ownMaterial }), ...(p.nozzle ? { nozzle: p.nozzle } : {}), grams: estimateFilament(positions, settings, p.material, nozzleOf(p), density(p)).grams });

  function showPlate() {
    if (isPhone()) setPane(null);
    setPlateView({ open: true });
    requestAnimationFrame(() => document.querySelector(".plate-bar")?.scrollIntoView({ block: "center" }));
  }

  /** "Show me" in the help: closes it and leads to the place. The open part stays as it is. */
  function showMe(target: HelpTarget) {
    setHelpOpen(false);
    const [kind, what = ""] = target.split(":") as [string, string | undefined];
    if (kind === "settings") return setSettingsOpen(what as SettingsFocus);
    if (kind === "calibrate") {
      if (!calibration) setCalibration({ kind: "printed", nominal: 8 });
      return pointAt(['[data-testid="calibration"]']);
    }
    setCalibration(undefined);
    if (kind === "pane") {
      setPane(what as Pane);
      return pointAt([".side-pane .pane-body:not([hidden])"]);
    }
    if (isPhone()) setPane(null);
    // With parts on the plate, the plate itself says more than the button.
    if (what === "plate-add" && plate.length > 0) return showPlate();
    // On phones the tools of the 3D view are behind one button.
    pointAt([`[data-testid="${what}"]`, ...(what.startsWith("tool-") ? ['[data-testid="tools-toggle"]'] : [])], () => toast(t("help.notHere")));
  }

  // The start card: what is done stays ticked (another material is not calibrated yet, a new part is not saved), and
  // the first rating closes it.
  const [startDone, setStartDone] = useState(readDone);
  /** A button of the card was used: it stays small from then on. */
  const [startBegun, setStartBegun] = useState(false);
  const calibratedOnce = useMemo(() => Object.values(profiles).some((p) => calibrationState(p) !== "none"), [profiles]);
  const choseCode = code !== exampleBox;
  useEffect(() => {
    if (!welcome) return;
    if (ratedPrints > 0) return closeWelcome();
    setStartDone((done) => addDone(done, [...(calibratedOnce ? ["calibrate" as const] : []), ...(choseCode || openPart ? ["part" as const] : [])]));
  }, [welcome, ratedPrints, calibratedOnce, choseCode, openPart]);
  const startStep = (step: StartStep) => {
    setStartBegun(true);
    if (step === "calibrate") return showMe("calibrate");
    if (step === "part") return showMe("pane:templates");
    // A download saves the part; from then on it can be rated.
    showMe(openPart ? "at:part-rate" : "at:download");
  };
  const startCard = (className: string) =>
    welcome && !calibration && <StartCard className={className} done={startDone} begun={startBegun} downloaded={!!openPart} onStep={startStep} onHelp={() => setHelpOpen("first-part")} onClose={closeWelcome} />;

  /** Several parts of the library at once: onto the plate, or as a zip with one 3MF each. */
  async function exportParts(parts: { id: string; name: string }[], to: "plate" | "zip") {
    if (batch || parts.length === 0) return;
    batchCancelled.current = false;
    setBatchTrouble(undefined);
    const progress = (done: number, name: string) => setBatch({ done, total: parts.length, name });
    progress(0, parts[0]!.name);
    try {
      const made = await makePieces(parts, {
        lib: library,
        profileFor: (p) => currentProfile(Object.values(profiles), p, ownMaterials),
        render: ({ code, ...own }) => renderOnce(code, own),
        note: to === "plate" ? t("part.plateNote") : t("part.exportNote", { kind: "3MF" }),
        onProgress: progress,
        cancelled: () => batchCancelled.current,
      });
      if (!made) return;
      const { pieces, failed } = made;
      const fresh = pieces.filter((p) => p.isNew);
      if (fresh.length) {
        // The open part goes on from its new version, unless it was opened with its old clearances.
        setOpenPart((o) => {
          const mine = fresh.find((p) => p.id === o?.id && p.from === o.n);
          return o && mine && !o.asMade ? { ...o, n: mine.n, madeWith: madeWith(mine.profile) } : o;
        });
        setLibraryRevision((r) => r + 1);
      }
      const doubtful = pieces.filter((p) => p.doubtful).map((p) => p.name);
      if (failed.length || doubtful.length) setBatchTrouble({ failed, doubtful });
      if (pieces.length === 0) return toast(t("batch.none"));
      const sources = pieces.map((p) => ({ partId: p.id, n: p.n, name: p.name }));
      const saved = fresh.length ? ` ${t("batch.saved", { count: fresh.length })}` : "";
      if (to === "plate") {
        for (const [i, p] of pieces.entries()) await layOnPlate(`${p.name} v${p.n}`, p.positions, p.settings, p.profile, sources[i]);
        toast(t("batch.onPlate", { count: pieces.length }) + saved, showPlate);
        return;
      }
      const files = await Promise.all(
        pieces.map(async (p) => {
          const all = Object.fromEntries(parseCustomizer(p.code).map((x) => [x.name, p.values[x.name] ?? x.default]));
          const file = buildExport({
            kind: "3mf",
            stl: p.stl,
            positions: p.positions,
            target: { name: p.name, n: p.n },
            profile: p.profile,
            settings: p.settings,
            values: all,
            code: p.code,
            suffix: fileNameSuffix(p.code, all, parseTranslations(p.code, i18n.language)),
            bodyLabel: (n) => t("export.body", { n }),
          });
          return { name: file.name, data: new Uint8Array(await file.blob.arrayBuffer()) };
        }),
      );
      reminders.remember(sources);
      downloadBlob(new Blob([zipFiles(files) as BlobPart], { type: "application/zip" }), `${t("batch.file")}_${new Date().toLocaleDateString("sv")}.zip`);
      toast(t("batch.zipped", { count: pieces.length }) + saved);
      noteDownload();
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBatch(undefined);
    }
  }

  async function probeOnPlate(u: FitUse) {
    const probe = await renderProbe(u);
    if (probe) await putOnPlate(`${openPart?.name ?? autoName()} – ${t("probe.file")} ${probeTag(u, t(`fit.${u.fit}`))}`, probe.positions, canRate ? printOf(u) : undefined);
  }

  const floating = rendered?.result.floating ?? 0;
  // Without a log OpenSCAD never ran (e.g. offline): no change of the part is to blame.
  const failed = !calibration && !!rendered && !rendered.result.ok && rendered.result.log.length > 0;
  const back = !calibration && errors > 0 && (failed || floating > 0) ? wayBack(lastGood, { code, values }, shownPane === "code") : undefined;
  function goBack() {
    if (!back) return;
    const broken = { code, values };
    setCode(back.code);
    setValues(back.values);
    toast(t("viewer.wentBack"), () => {
      setCode(broken.code);
      setValues(broken.values);
    }, t("part.undo"));
  }
  const backButton = back && <button type="button" className="go-back" onClick={goBack} data-testid="go-back">{t("viewer.goBack")}</button>;
  const exportActions = (
    <div className="export-actions">
      {/* On phones the 3D view may be scrolled away: say here why nothing can be downloaded. */}
      {failed && (
        <div className="phone-only export-trouble" data-testid="export-trouble">
          <span>{t("viewer.failed")}</span> {backButton}
        </div>
      )}
      {along && canExport && (
        <label className="print-along" data-testid="print-along">
          <input type="checkbox" checked={alongTicked} onChange={(e) => setAlongTicked(e.target.checked)} />
          <span>{t("along.label", { fit: t(`fit.${along.fit}`) })} <span className="muted print-along-why">{t("along.why")}</span></span>
        </label>
      )}
      <button disabled={!canExport || saving} onClick={() => void download("3mf")} className="primary" data-testid="download"><span className="label-long">{t("export.threemf")}</span><span className="label-short">3MF</span></button>
      <button disabled={!canExport || saving} onClick={() => void download("stl")}><span className="label-long">{t("export.stl")}</span><span className="label-short">STL</span></button>
      {!calibration && (
        <button disabled={!canExport || saving || !rendered?.positions} onClick={() => void withModel((_stl, positions) => partOnPlate(positions))} data-testid="plate-add">
          {t("plate.add")}
        </button>
      )}
      {!calibration && (
        <button disabled={!code.trim()} onClick={shareCurrent} data-testid="share">
          {t("shareLink.button")}
        </button>
      )}
    </div>
  );
  // Probe pieces, the plate and the "saved" note: under the buttons on the desktop, scrolling with the page on phones.
  const exportExtras = (
    <div className="export-extras">
      {!calibration && <ProbeList fits={fits} profile={profile} counts={ratedCounts} holds={holds} printed={(u) => printedProbe(reminders.list, profile.id, u)} onRated={(p) => onRated(p.partId, p.n)} onError={(e) => toast(errorText(e))} onDownload={downloadProbe} onDownloadAll={downloadProbes} onPlate={probeOnPlate} disabled={!canExport} />}
      <PlateBar printer={printerSpec} onDownloaded={reminders.remember} />
      {exportSaved && exportSaved.fingerprint === fingerprint && !calibration && (
        <p className="muted export-saved" data-testid="export-saved">{t("export.saved", { name: exportSaved.name, n: exportSaved.n })}</p>
      )}
    </div>
  );
  const exportButtons = (
    <>
      {exportExtras}
      {exportActions}
    </>
  );

  return (
    <OpenHelp.Provider value={setHelpOpen}>
    <div className={`app ${shownPane ? `pane-${shownPane}` : "pane-none"}`}>
      <header>
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" width={28} height={28} />
          <div>
            <h1>
              Partailor <span className="edition">{EDITION}</span>{" "}
              <a className="beta-badge" href={feedbackUrl()} target="_blank" rel="noreferrer" title={t("beta.title")} data-testid="beta-badge">Beta</a>
            </h1>
            <span className="muted tagline">{t("tagline")}</span>
          </div>
        </div>
        <div className="header-actions">
          <StatusBadge status={status} label={t(`status.${status}`)} detail={engineError} />
          <button className="link lang-toggle" onClick={() => i18n.changeLanguage(i18n.language.startsWith("de") ? "en" : "de")}>
            {t("lang")}
          </button>
          <button className="link help-button" onClick={() => setHelpOpen(true)} title={t("help.button")} aria-label={t("help.button")} data-testid="help-button">
            <Icon name="help" size={18} />
          </button>
          <button className="link settings-button" onClick={() => setSettingsOpen(true)} title={t("settings.title")} aria-label={t("settings.title")}>
            {sysInfo?.update.available ? <span className="update-dot">{t("update.badge")}</span> : <Icon name="settings" size={18} />}
          </button>
        </div>
        <OutsideBanner onSetPassword={() => setSettingsOpen(true)} />
      </header>
      {/* On phones the sidebar sits far down, so the start card shows under the header instead. */}
      {startCard("welcome-top")}
      <Toasts />
      {sharing && <ShareDialog url={sharing.url} title={sharing.title} libraries={sharing.libraries} onClose={() => setSharing(undefined)} />}
      {STATIC && <UpdateReady />}
      {helpOpen && <HelpDialog article={typeof helpOpen === "string" ? helpOpen : undefined} onClose={() => setHelpOpen(false)} onShow={showMe} />}
      {news.length > 0 && (
        <WhatsNewDialog
          changes={news}
          onClose={() => {
            markChangesSeen();
            setNews([]);
          }}
          onArticle={(id) => {
            markChangesSeen();
            setNews([]);
            setHelpOpen(id);
          }}
        />
      )}
      {settingsOpen && <SettingsDialog focus={typeof settingsOpen === "string" ? settingsOpen : undefined} materials={{ ...(ownMaterial === undefined ? {} : { current: ownMaterial }), onUse: (m, own) => (own === undefined ? setMaterial(m) : pickMaterial(m, own)), onRename: (from, to) => renameMaterial(from, to).then(() => renameAmsMaterial(printer, from, to)) }} info={sysInfo} onInfo={setSysInfo} onClose={() => setSettingsOpen(false)} printer={printer} onPrinter={setPrinter} onRenamePrinter={(from, to) => renamePrinter(from, to).then(() => renameAmsPrinter(from, to))} />}

      <aside className="sidebar">
        {startCard("welcome-in-sidebar")}
        {!calibration && reminders.due && (
          <PrintReminderCard
            key={`${reminders.due.partId}-${reminders.due.n}`}
            reminder={reminders.due}
            onRated={() => onRated(reminders.due!.partId, reminders.due!.n)}
            onSnooze={() => reminders.snooze(reminders.due!.partId, reminders.due!.n)}
            onForget={() => reminders.forget(reminders.due!.partId, reminders.due!.n)}
            onError={(e) => toast(errorText(e))}
          />
        )}
        {!calibration && !reminders.due && hold.question && (
          <HoldCard
            key={hold.question.of}
            question={hold.question}
            onAnswered={() => {
              setLibraryRevision((r) => r + 1);
              toast(t("hold.thanks"));
            }}
            onLater={() => hold.putLater(hold.question!.of)}
            onError={(e) => toast(errorText(e))}
          />
        )}
        {thanks && <p className="chat-note rated-thanks" data-testid="rated-thanks">{t("remind.thanks")}</p>}
        <ProfilePanel
          profile={ownProfile}
          material={material}
          onMaterial={pickMaterial}
          ownMaterials={ownMaterials}
          {...(calibration ? {} : { onOwnMaterial: () => setSettingsOpen("materials") })}
          {...(calibration ? {} : { onPrinter: setPrinter, onNozzle: setNozzle, savedPrinters, rated: ratedPrints, counts: ratedCounts, probes: ratedProbes, holds, onRemoveProbe: removeProbe, start: profileStart, onUndo: undoProfile, ...(profileStore === "library" ? { onRatedOther: rated, onError: (e: Error) => toast(errorText(e)) } : {}), ...(profileSaved ? { onReset: startOver } : {}) })}
          onCalibrate={calibration ? undefined : () => setCalibration({ kind: "printed", nominal: 8 })}
          {...(suggestion && !calibration
            ? {
                suggestion: {
                  changes: suggestion.changes,
                  drift: suggestion.drift,
                  onApply: () => {
                    // Changed elsewhere meanwhile: the suggestion was made for other values.
                    saveProfile((current) => {
                      if (JSON.stringify([current.printed, current.external, current.thread]) !== JSON.stringify([ownProfile.printed, ownProfile.external, ownProfile.thread])) throw new Error(t("profile.changedElsewhere"));
                      return withHistory(applySuggestion(current, suggestion), current, "feedback");
                    }).then(
                      () => toast(t("toast.profileUpdated")),
                      (e: unknown) => toast(errorText(e)),
                    );
                  },
                  onDismiss: () => dismissSuggestion(suggestion.key),
                },
              }
            : {})}
        />
        {profileError && <p className="chat-note error sidebar-note">{profileError}</p>}
        {calibration ? (
          <CalibrationPanel
            setup={calibration}
            onSetup={setCalibration}
            profile={ownProfile}
            onSave={saveProfile}
            onClose={() => {
              setCalibration(undefined);
              // Back to the button that led here.
              requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-testid="calibrate"]')?.focus({ preventScroll: true }));
            }}
            exportSlot={exportButtons}
          />
        ) : (
          <>
            {STATIC && <InAppWarning />}
            {library.kind === "browser" && <SafariHint />}
            {library.kind === "browser" && <BackupReminder />}
            <SupportCard />
            <PartBar
              part={openPart}
              dirty={dirty}
              {...(otherClearances ? { clearances: "changed" as const } : profile !== ownProfile && clearancesChanged(openPart, ownProfile, code) ? { clearances: "asMade" as const } : {})}
              {...(openPart?.madeWith?.id === ownProfile.id ? { onAsMade: (on: boolean) => setOpenPart((p) => p && { ...p, asMade: on }) } : {})}
              disabled={saving || chatBusy}
              {...(saveError ? { error: saveError } : {})}
              onSaveVersion={async (note) => !!(await savePart({ note }))}
              onSaveNew={async (name) => !!(await savePart({ name }))}
              onNew={newPart}
            />
            {openPart && (
              <div className="part-rate" data-testid="part-rate">
                <RateVersion
                  key={`${openPart.id}-${openPart.n}`}
                  partId={openPart.id}
                  n={openPart.n}
                  label={t("part.rate", { n: openPart.n })}
                  onSaved={() => onRated(openPart.id, openPart.n)}
                  onError={(e) => setSaveError(errorText(e))}
                />
              </div>
            )}
            {stlPart && (
              <div className="stl-note" data-testid="stl-note">
                {importNote && <p className={`chat-note${importNote.warn ? " error" : ""}`}>{importNote.text}</p>}
                {stlPart.features.length === 0 && <p className="muted">{t("stl.hint")}</p>}
                {!stlEditable && <p className="muted">{t("viewer.featureEdited")}</p>}
                {modelHoles && modelHoles.length > 0 && <FitCheck key={viewKey} holes={modelHoles} features={stlPart.features} profile={profile} onFit={addFeature} onRemove={removeFeature} onMark={setMarkedHoles} />}
              </div>
            )}
            {/* A model just imported has no sliders yet; the note above says what to do. */}
            {!(stlEditable && params.length === 0) && (
              <ParamPanel
                params={params}
                values={effectiveValues}
                onChange={(name, v) => setValues((prev) => ({ ...prev, [name]: v }))}
                onReset={() => setValues({})}
                undo={{ canUndo: history.current.past.length > 0, canRedo: history.current.future.length > 0, onUndo: () => step(undo), onRedo: () => step(redo) }}
                tr={paramTr}
              />
            )}
            <PrintPanel settings={print.settings} fromCode={print.found} onChange={(next) => setCode((c) => setPrintSettings(c, next))} estimate={filament} {...(printTime !== undefined ? { time: printTime } : {})} material={profile.material} {...(profile.ownMaterial === undefined ? {} : { ownMaterial: profile.ownMaterial })} nozzle={nozzle} printer={printerSpec} onCosts={() => setSettingsOpen("costs")} />
            <div className="export" ref={exportRef}>{exportButtons}</div>
            <button className="link phone-only open-code" onClick={() => setPane("code")} data-testid="open-code">{t("code.open")}</button>
          </>
        )}
        <LegalLinks onOpen={setLegalPage} />
      </aside>
      {STATIC && legalPage && <LegalDialog page={legalPage} onClose={() => setLegalPage(undefined)} />}

      <input ref={importRef} type="file" accept=".scad,.zip,.stl,.3mf,text/plain,application/zip,model/stl,model/3mf" hidden data-testid="share-file" onChange={(e) => e.target.files?.[0] && void importFile(e.target.files[0])} />
      {pickModel && (
        <ModelPick
          models={pickModel}
          onPick={(m) => {
            try {
              openMesh(m.name || t("stl.unnamed", { n: pickModel.indexOf(m) + 1 }), m.mesh, m.skipped);
            } catch (e) {
              importFailed(e);
            }
          }}
          onClose={() => setPickModel(undefined)}
        />
      )}
      {/* The result of a render, for screen readers: the 3D view says nothing. */}
      <div className="sr-only" role="status" data-testid="render-status">
        {!busy && rendered && (errors > 0 ? t("log.errors", { count: errors }) : size ? `${t("viewer.size")}: ${size.map((n) => fixed(n, 1)).join(" × ")} mm` : "")}
      </div>
      <main className={`stage${fullscreen ? " stage-fullscreen" : ""}`}>
        <Viewer positions={platePreview?.positions ?? rendered?.positions} bbox={platePreview?.bbox ?? rendered?.bbox} viewKey={platePreview ? "plate" : calibration ? `calibration-${calibration.kind}` : viewKey} {...(platePreview ? { bed: [bed[0], bed[1]] as [number, number] } : calibration ? {} : { plate: [bed[0], bed[1]] as [number, number] })} testPiece={!!calibration} {...(calibration ? {} : { print: print.settings })} nozzle={nozzle} onCanvas={(c) => (canvasRef.current = c)} {...(featureTools && !calibration && !platePreview ? { features: featureTools } : {})} />
        <div className="overlay">
          {platePreview ? (
            <span data-testid="plate-preview">{t("plate.preview", { n: platePreview.shown + 1, plates: platePreview.plates, printer: printerSpec.name })}</span>
          ) : size ? (
            <span data-testid="bbox">
              {t("viewer.size")}: {size.map((n) => fixed(n, 2)).join(" × ")} mm
            </span>
          ) : (
            <span>{t("viewer.empty")}</span>
          )}
          {!platePreview && tooBig.length > 0 && size && (
            <span className="warning" data-testid="too-big">
              <Icon name="alert" size={14} />{" "}
              {t("printers.tooBig", {
                printer: printerSpec.name,
                volume: t("printers.sizes", { w: bed[0], d: bed[1], h: bed[2] }),
                what: [
                  ...(tooBig.includes("footprint") ? [t("printers.tooWide", { x: num1(size[0]!), y: num1(size[1]!) })] : []),
                  ...(tooBig.includes("height") ? [t("printers.tooHigh", { z: num1(size[2]!) })] : []),
                ].join(", "),
              })}
            </span>
          )}
          {(slow || stopped) && (
            <span className="long-render" data-testid="long-render">
              {t(slow ? "viewer.slow" : "viewer.stopped")}
              <button type="button" onClick={slow ? stop : again}>{t(slow ? "viewer.stop" : "viewer.again")}</button>
            </span>
          )}
          {rendered?.result.ok && !slow && !stopped && <span className="muted">{t("viewer.renderedIn", { ms: rendered.result.ms })}</span>}
          {errors === 0 && missingCode && !calibration && !platePreview && (
            <button className="link warning show-errors" onClick={showProblem} data-testid="show-missing">
              <Icon name="alert" size={14} /> {t("log.missing")}
            </button>
          )}
          {errors > 0 &&
            (calibration ? (
              <span className="error">{t("log.errors", { count: errors })}</span>
            ) : (
              <>
                {failed && <span className="error render-failed" data-testid="render-failed">{t("viewer.failed")}{size && lastGood ? ` ${t("viewer.showsLast")}` : ""}</span>}
                {backButton}
                <button className="link error show-errors" onClick={showProblem} data-testid="show-errors">
                  <Icon name="alert" size={14} /> {floating ? t("viewer.floating", { count: floating }) : t("log.show", { count: errors })}
                </button>
              </>
            ))}
        </div>
        <button
          className="fullscreen-toggle"
          onClick={() => setFullscreen(!fullscreen)}
          aria-label={t(fullscreen ? "viewer.fullscreenExit" : "viewer.fullscreen")}
          title={t(fullscreen ? "viewer.fullscreenExit" : "viewer.fullscreen")}
          data-testid="fullscreen"
        >
          <Icon name={fullscreen ? "x" : "maximize"} size={18} />
        </button>
        <div className="pane-toggle" role="tablist">
          {PANES.map((p) => (
            <button key={p} role="tab" aria-selected={shownPane === p} className={shownPane === p ? "active" : ""} onClick={() => (calibration ? leaveCalibration(p) : setPane(pane === p ? null : p))}>
              {t(`pane.${p}`)}
            </button>
          ))}
        </div>
      </main>

      {/* The chat stays mounted while hidden so a running turn keeps streaming into it. */}
      {!calibration && (
        <section className="side-pane" hidden={!pane} aria-label={pane ? t(`pane.${pane}`) : undefined}>
          <div hidden={pane !== "chat"} className="pane-body">
            <DesignChat
              profile={profile}
              code={code}
              changedValues={values}
              chat={chat}
              setChat={setChat}
              onBusy={setChatBusy}
              lastRender={lastRender}
              onReplace={offerUndo}
              onCode={(next) => {
                // Code from the chat comes without an imported mesh: it goes back in.
                setCode(joinMesh(next, editCode.mesh));
                setValues({});
              }}
            />
          </div>
          {pane === "code" && (
            <div className="pane-body">
              <div className="panel-head">
                <h2 className="help-heading">{t("code.title")} <HelpLink id="code" about={t("code.title")} /></h2>
                <div className="code-actions">
                  <button onClick={() => editorRef.current?.toggleSearch()} data-testid="code-search">{t("code.search")}</button>
                  <button onClick={() => importRef.current?.click()} disabled={chatBusy} data-testid="share-import">{t("share.import")}</button>
                  <button onClick={() => void exportFile()} disabled={!code.trim()} data-testid="share-export">{t("share.export")}</button>
                  <button onClick={() => void exportMakerworld()} disabled={!code.trim() || !!stlPart} title={t("share.makerworldTitle")} data-testid="share-makerworld">{t("share.makerworld")}</button>
                </div>
              </div>
              <p className="muted share-hint">{t("share.hint")}</p>
              {importError && <p className="chat-note error">{importError}</p>}
              <CodeEditor
                ref={editorRef}
                value={editCode.code}
                partKey={viewKey}
                onChange={(c) => setCode(joinMesh(c, editCode.mesh))}
                problems={rendered?.code === code ? explained : undefined}
                goTo={goToLine}
                onWent={() => setGoToLine(undefined)}
              />
              <LogPanel result={rendered?.result} problems={problems} onLine={(line) => setGoToLine({ line })} />
            </div>
          )}
          {pane === "templates" && (
            <div className="pane-body">
              <TemplatePanel disabled={chatBusy} onPick={(tpl) => startFromTemplate(tpl.id, tpl.code)} onImportStl={() => importRef.current?.click()} />
              {importError && <p className="chat-note error">{importError}</p>}
            </div>
          )}
          {pane === "library" && (
            <div className="pane-body">
              <LibraryPanel
                openPartId={openPart?.id}
                revision={libraryRevision}
                canOpen={!chatBusy}
                batch={batch}
                trouble={batchTrouble}
                canExport={profileStore !== "loading" && status !== "error"}
                unsavedPartId={dirty ? openPart?.id : undefined}
                onExport={(parts, to) => void exportParts(parts, to)}
                onDismissTrouble={() => setBatchTrouble(undefined)}
                onCancelExport={() => {
                  batchCancelled.current = true;
                  dropOnce();
                }}
                onOpen={(part, n) => void openVersion(part, n)}
                onShare={(part, n) => void shareVersion(part, n)}
                onFeedback={() => {
                  setLibraryRevision((r) => r + 1);
                  if (welcome) closeWelcome();
                }}
                onRenamed={(id, name) => setOpenPart((p) => (p?.id === id ? { ...p, name } : p))}
                onDeleted={(id) => {
                  if (openPart?.id === id) setOpenPart(null);
                  setLibraryRevision((r) => r + 1);
                }}
              />
            </div>
          )}
        </section>
      )}

      {/* Phone: the main views in a bar at the bottom, in reach of the thumb. Code sits under "Adjust". */}
      <nav className="phone-nav" aria-label={t("nav.label")} ref={navRef}>
        {([null, "chat", "templates", "library"] as const).map((p) => {
          const active = !calibration && (p === null ? pane === null || pane === "code" : pane === p);
          return (
            <button key={p ?? "adjust"} className={active ? "active" : ""} aria-current={active ? "page" : undefined} onClick={() => { if (calibration) leaveCalibration(p); else setPane(p); window.scrollTo({ top: 0 }); }} data-testid={`nav-${p ?? "adjust"}`}>
              <Icon name={NAV_ICONS[p ?? "adjust"]} size={22} className="nav-icon" />
              {t(`nav.${p ?? "adjust"}`)}
            </button>
          );
        })}
      </nav>
    </div>
    </OpenHelp.Provider>
  );
}

/** The engine state; on phones only a coloured dot, whose text shows on a tap and always for an error. */
function StatusBadge({ status, label, detail }: { status: string; label: string; detail?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => setOpen(false), 3000);
    return () => clearTimeout(timer);
  }, [open]);
  return (
    <button type="button" className={`status status-${status}${open ? " open" : ""}`} title={detail ?? label} aria-label={label} onClick={() => setOpen(!open)} data-testid="status">
      <span className="status-text">{label}</span>
    </button>
  );
}

/** A size in mm with at most one decimal. */
const num1 = (n: number) => plain(Math.round(n * 10) / 10);
