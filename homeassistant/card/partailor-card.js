/**
 * Partailor card for Home Assistant dashboards: rate the last print where you see it, and see the state of your fit
 * profile. Needs the Partailor Server add-on, shown in the sidebar. https://github.com/dhirschi/partailor
 *
 * It opens the same connection to the add-on as the sidebar does (Ingress) and asks its `api/card`. No build step and
 * no dependencies: this file is what gets installed.
 *
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */
export const VERSION = "1.0.0";
const REFRESH_MS = 60_000;
const RATINGS = ["fits", "tight", "loose"];

export const TEXT = {
  en: {
    description: "Rate how your prints fitted, and see your fit profile.",
    loading: "Loading …",
    ready: (time) => `Done ${time}`,
    exported: (time) => `Downloaded ${time}`,
    testPiece: (size) => `Test piece ${size} mm`,
    question: "How did it fit?",
    fits: "Fits",
    tight: "Too tight",
    loose: "Too loose",
    whichTight: "What was too tight?",
    whichLoose: "What was too loose?",
    whole: "Not sure",
    back: "Back",
    notPrinted: "Not printed",
    thanks: "Thanks, your profile learns from it.",
    next: "Next print",
    of: (i, n) => `${i} of ${n}`,
    ratings: (n) => (n === 1 ? "1 rating" : `${n} ratings`),
    calibration: { none: "not calibrated", partial: "partly calibrated", full: "calibrated" },
    noProfile: "No fit profile yet. Calibrate your printer in Partailor.",
    open: "Open Partailor",
    retry: "Try again",
    fit: { loose: "loose", slide: "slides", press: "press fit" },
    printer: "Printer",
    allPrinters: "All printers",
    errors: {
      noAddon: "Partailor was not found. Install the add-on Partailor Server and switch on “Show in sidebar”.",
      notAdmin: "Only administrators can use Partailor in Home Assistant.",
      stopped: "Partailor is not running. Start the add-on.",
      old: "This card needs a newer version of the add-on Partailor Server.",
      failed: "Partailor does not answer right now.",
      notSaved: "The rating was not saved. Try again.",
    },
  },
  de: {
    description: "Bewerte, wie deine Drucke passen, und sieh dein Passungsprofil.",
    loading: "Lädt …",
    ready: (time) => `Fertig ${time}`,
    exported: (time) => `Heruntergeladen ${time}`,
    testPiece: (size) => `Probestück ${size} mm`,
    question: "Wie hat es gepasst?",
    fits: "Passt",
    tight: "Zu eng",
    loose: "Zu locker",
    whichTight: "Was war zu eng?",
    whichLoose: "Was war zu locker?",
    whole: "Weiß nicht",
    back: "Zurück",
    notPrinted: "Nicht gedruckt",
    thanks: "Danke, dein Profil lernt daraus.",
    next: "Nächster Druck",
    of: (i, n) => `${i} von ${n}`,
    ratings: (n) => (n === 1 ? "1 Bewertung" : `${n} Bewertungen`),
    calibration: { none: "nicht kalibriert", partial: "teilweise kalibriert", full: "kalibriert" },
    noProfile: "Noch kein Passungsprofil. Kalibriere deinen Drucker in Partailor.",
    open: "Partailor öffnen",
    retry: "Noch einmal versuchen",
    fit: { loose: "locker", slide: "gleitet", press: "Presssitz" },
    printer: "Drucker",
    allPrinters: "Alle Drucker",
    errors: {
      noAddon: "Partailor wurde nicht gefunden. Installiere das Add-on Partailor Server und schalte „In der Seitenleiste anzeigen“ ein.",
      notAdmin: "Partailor können in Home Assistant nur Administratoren nutzen.",
      stopped: "Partailor läuft nicht. Starte das Add-on.",
      old: "Diese Karte braucht eine neuere Version des Add-ons Partailor Server.",
      failed: "Partailor antwortet gerade nicht.",
      notSaved: "Die Bewertung wurde nicht gespeichert. Versuch es noch einmal.",
    },
  },
};
export const langOf = (hass) => (String(hass?.language ?? "en").toLowerCase().startsWith("de") ? "de" : "en");

/** "2 hours ago" in the user's language. */
export function ago(ms, lang, now = Date.now()) {
  const minutes = Math.max(0, Math.round((now - ms) / 60_000));
  const format = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 24 * 60) return format.format(-Math.round(minutes / 60), "hour");
  return format.format(-Math.round(minutes / (24 * 60)), "day");
}

/** The add-on's page in the sidebar, which has its slug as path: "a1b2c3d4_partailor", or "local_partailor". */
export const findAddon = (hass) => Object.keys(hass?.panels ?? {}).find((path) => /^[a-z0-9]+_partailor$/.test(path));

class CardError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

/** Calls one of Home Assistant's commands for add-ons; versions before autumn 2026 only know the general one. */
async function ask(hass, command, before) {
  try {
    return await hass.callWS(command);
  } catch (e) {
    if (e?.code !== "unknown_command") throw e;
    return hass.callWS({ type: "supervisor/api", ...before });
  }
}

/** One connection to the add-on for all cards on the page. */
export class Connection {
  constructor(fetcher = (...args) => fetch(...args), setCookie = (c) => void (document.cookie = c)) {
    this.fetcher = fetcher;
    this.setCookie = setCookie;
  }
  async open(hass) {
    if (hass.user && !hass.user.is_admin) throw new CardError("notAdmin");
    const slug = findAddon(hass);
    if (!slug) throw new CardError("noAddon");
    const info = await ask(hass, { type: "supervisor/ingress/info", slug }, { endpoint: `/addons/${slug}/info`, method: "get" });
    if (info.state && !["started", "startup"].includes(info.state)) throw new CardError("stopped");
    if (!info.ingress_url) throw new CardError("noAddon");
    const { session } = await ask(hass, { type: "supervisor/ingress/session", slug }, { endpoint: "/ingress/session", method: "post" });
    // As Home Assistant's own pages do it (frontend, data/hassio/ingress.ts).
    this.setCookie(`ingress_session=${session};path=/api/hassio_ingress/;SameSite=Strict${globalThis.location?.protocol === "https:" ? ";Secure" : ""}`);
    return info.ingress_url.replace(/\/?$/, "/");
  }
  connect(hass) {
    this.base ??= this.open(hass).catch((e) => {
      this.base = undefined;
      throw e;
    });
    return this.base;
  }
  async call(hass, path, body) {
    for (let again = false; ; again = true) {
      const base = await this.connect(hass);
      const res = await this.fetcher(base + path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
      if (res.ok) return { base, data: await res.json() };
      // The session has ended, or the add-on has a new address after a restart.
      if ([401, 403, 502, 503].includes(res.status) && !again) {
        this.base = undefined;
        continue;
      }
      if (res.status === 404 && (await res.json().catch(() => ({}))).error === "not_open") return { base, data: { gone: true } };
      throw new CardError(res.status === 404 ? "old" : "failed");
    }
  }
}
const shared = new Connection();

/** An element with properties and children; text is always set as text, never as HTML. */
function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === false) continue;
    if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
    else el.setAttribute(key, value === true ? "" : value);
  }
  el.append(...children.flat().filter((c) => c !== undefined && c !== false && c !== null));
  return el;
}

const STYLE = `
  :host { display: block; }
  ha-card { padding: 16px; display: flex; flex-direction: column; gap: 12px; height: 100%; box-sizing: border-box; color: var(--primary-text-color); }
  p { margin: 0; }
  .muted { color: var(--secondary-text-color); font-size: 14px; }
  .print { display: flex; gap: 12px; align-items: center; }
  .print > div { min-width: 0; flex: 1; }
  .name { font-weight: 500; font-size: 16px; overflow-wrap: anywhere; }
  img { width: 72px; height: 72px; object-fit: cover; border-radius: 8px; background: var(--secondary-background-color); flex: none; }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; }
  .buttons > * { flex: 1 1 auto; }
  button { font: inherit; font-size: 14px; min-height: 44px; padding: 6px 12px; border-radius: 10px; border: 1px solid var(--divider-color); background: transparent; color: var(--primary-text-color); cursor: pointer; }
  @media (hover: hover) { button:hover { background: var(--secondary-background-color); } }
  button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
  button:disabled { opacity: 0.5; cursor: default; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
  .text { border: 0; padding: 6px 4px; color: var(--secondary-text-color); }
  .foot { border-top: 1px solid var(--divider-color); padding-top: 12px; }
  .foot:first-child { border-top: 0; padding-top: 0; }
  .foot > p { flex: 1 1 180px; min-width: 0; }
  .error { color: var(--error-color); font-size: 14px; }
`;

const Base = globalThis.HTMLElement ?? class {};

export class PartailorCard extends Base {
  static getConfigElement() {
    return document.createElement("partailor-card-editor");
  }
  static getStubConfig() {
    return {};
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this.config = {};
    /** The print shown. */
    this.index = 0;
  }
  setConfig(config) {
    if (config.printer !== undefined && typeof config.printer !== "string") throw new Error("printer must be a name");
    const changed = config.printer !== this.config.printer;
    this.config = config;
    if (changed && this.hassObject) void this.load();
  }
  set hass(hass) {
    const first = !this.hassObject;
    const lang = this.hassObject && langOf(this.hassObject);
    this.hassObject = hass;
    if (first) {
      this.render();
      void this.load();
    } else if (lang !== langOf(hass)) void this.load();
  }
  getCardSize() {
    return this.state?.prints.length ? 4 : 2;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }
  connectedCallback() {
    this.look = () => document.visibilityState === "visible" && this.hassObject && void this.load();
    this.timer = setInterval(this.look, REFRESH_MS);
    document.addEventListener("visibilitychange", this.look);
    // Back on a dashboard that was left: what it shows may be old.
    if (this.state) this.look();
  }
  disconnectedCallback() {
    clearInterval(this.timer);
    clearTimeout(this.thanksTimer);
    document.removeEventListener("visibilitychange", this.look);
  }

  get text() {
    return TEXT[langOf(this.hassObject)];
  }

  async load() {
    const run = (this.run = (this.run ?? 0) + 1);
    const query = new URLSearchParams({ lang: langOf(this.hassObject), ...(this.config.printer ? { printer: this.config.printer } : {}) });
    let next;
    try {
      const { base, data } = await shared.call(this.hassObject, `api/card?${query}`);
      next = { base, state: data, error: undefined };
    } catch (e) {
      // A short interruption does not take away what is shown.
      next = { base: this.base, state: e?.kind || !this.state ? undefined : this.state, error: this.state && !e?.kind ? undefined : (e?.kind ?? "failed") };
    }
    // A later request has overtaken this one, or a rating is being saved.
    if (run !== this.run || this.saving) return;
    const seen = JSON.stringify([this.state, this.error, langOf(this.hassObject)]);
    const shown = this.state?.prints[this.index];
    Object.assign(this, next);
    // Stay at the same print when others come and go.
    const at = shown ? (this.state?.prints ?? []).findIndex((p) => p.partId === shown.partId && p.n === shown.n) : -1;
    if (at < 0) this.which = undefined;
    this.index = Math.max(0, at);
    if (JSON.stringify([this.state, this.error, langOf(this.hassObject)]) !== seen || !this.drawn) this.render();
  }

  async send(path, body, thanks) {
    if (this.saving) return;
    this.saving = true;
    this.trouble = false;
    this.render();
    try {
      await shared.call(this.hassObject, path, body);
      this.which = undefined;
      this.state = { ...this.state, prints: this.state.prints.filter((p) => !(p.partId === body.partId && p.n === body.n)) };
      this.index = 0;
      if (thanks) {
        this.thanks = true;
        clearTimeout(this.thanksTimer);
        this.thanksTimer = setTimeout(() => {
          this.thanks = false;
          this.render();
        }, 4000);
      }
    } catch {
      this.trouble = true;
    }
    this.saving = false;
    this.render();
    if (!this.trouble) void this.load();
  }
  rate(print, rating, about) {
    if (rating !== "fits" && about === undefined && print.fits.length > 1) {
      this.which = rating;
      this.render();
      this.shadowRoot.querySelector("[data-which]")?.focus();
      return;
    }
    void this.send("api/card/rate", { partId: print.partId, n: print.n, rating, ...(about === undefined ? {} : about === null ? { fit: null } : { fit: about.fit, mate: about.mate }) }, true);
  }
  openPartailor() {
    history.pushState(null, "", `/${findAddon(this.hassObject)}`);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  render() {
    this.drawn = true;
    const { text: t, state, error } = this;
    const body = [];
    if (error) {
      body.push(h("p", { role: "alert" }, t.errors[error] ?? t.errors.failed));
      if (error !== "notAdmin") body.push(h("div", { class: "buttons" }, h("button", { onclick: () => void this.load() }, t.retry)));
    } else if (!state) body.push(h("p", { class: "muted" }, t.loading));
    else {
      if (this.thanks) body.push(h("p", { role: "status" }, t.thanks));
      const print = state.prints[this.index];
      if (print) body.push(...this.printView(print, state.prints.length));
      const p = state.profile;
      const details = p && [t.calibration[p.calibration], t.ratings(p.ratings)].join(", ");
      body.push(
        h("div", { class: "row foot" },
          p ? h("p", {}, `${p.printer} · ${p.material} · ${p.nozzle.toLocaleString(langOf(this.hassObject))} mm`, h("br"), h("span", { class: "muted" }, details)) : h("p", { class: "muted" }, t.noProfile),
          h("button", { onclick: () => this.openPartailor() }, t.open)),
      );
    }
    this.shadowRoot.replaceChildren(h("style", {}, STYLE), h("ha-card", {}, body));
  }

  printView(print, count) {
    const { text: t } = this;
    const lang = langOf(this.hassObject);
    const size = print.probe?.size.map((v) => v.toLocaleString(lang)).join(" × ");
    const when = print.finished ? t.ready(ago(Date.parse(print.finished), lang)) : t.exported(ago(print.at, lang));
    const which = this.which ?? print.rating;
    const off = this.saving;
    const answers = which
      ? [
          ...print.fits.map((f, i) => h("button", { disabled: off, "data-which": i === 0, onclick: () => this.rate(print, which, f) }, `${f.names.join(", ")} (${t.fit[f.fit] ?? f.fit})`)),
          h("button", { disabled: off, onclick: () => this.rate(print, which, null) }, t.whole),
        ]
      : RATINGS.map((r) => h("button", { disabled: off, onclick: () => this.rate(print, r) }, t[r]));
    return [
      h("div", { class: "print" },
        print.thumbnail && h("img", { src: this.base + print.thumbnail, alt: "", onerror: (e) => e.target.remove() }),
        h("div", {}, h("p", { class: "name" }, print.probe ? t.testPiece(size) : print.name), h("p", { class: "muted" }, print.probe ? when : `v${print.n} · ${when}`)),
        count > 1 && h("button", { "aria-label": t.next, title: t.next, onclick: () => {
          this.index = (this.index + 1) % count;
          this.which = undefined;
          this.trouble = false;
          this.render();
        } }, `${t.of(this.index + 1, count)} ›`)),
      h("div", { class: "row" },
        h("p", { id: "question" }, which ? (which === "tight" ? t.whichTight : t.whichLoose) : t.question),
        this.which
          ? h("button", { class: "text", disabled: off, onclick: () => {
              this.which = undefined;
              this.render();
            } }, t.back)
          : h("button", { class: "text", disabled: off, onclick: () => void this.send("api/prints/close", { partId: print.partId, n: print.n }, false) }, t.notPrinted)),
      h("div", { class: "buttons", role: "group", "aria-labelledby": "question" }, answers),
      this.trouble && h("p", { class: "error", role: "alert" }, t.errors.notSaved),
    ].filter(Boolean);
  }
}

/** The card's settings: which printer it is about. */
export class PartailorCardEditor extends Base {
  setConfig(config) {
    this.config = config;
    this.render();
  }
  set hass(hass) {
    const first = !this.hassObject;
    this.hassObject = hass;
    if (first)
      shared.call(hass, "api/card").then(({ data }) => {
        this.printers = data.printers;
        this.render();
      }, () => this.render());
    if (this.form) this.form.hass = hass;
  }
  render() {
    if (!this.hassObject || !this.config) return;
    const t = TEXT[langOf(this.hassObject)];
    if (!this.form) {
      this.form = document.createElement("ha-form");
      this.form.computeLabel = () => t.printer;
      this.form.addEventListener("value-changed", (e) => {
        e.stopPropagation();
        const { printer, ...rest } = { ...this.config, ...e.detail.value };
        this.config = { ...rest, ...(printer ? { printer } : {}) };
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this.config }, bubbles: true, composed: true }));
      });
      this.append(this.form);
    }
    const names = [...new Set([...(this.printers ?? []), ...(this.config.printer ? [this.config.printer] : [])])];
    this.form.hass = this.hassObject;
    this.form.schema = [{ name: "printer", selector: { select: { mode: "dropdown", options: [{ value: "", label: t.allPrinters }, ...names.map((n) => ({ value: n, label: n }))] } } }];
    this.form.data = { printer: this.config.printer ?? "" };
  }
}

if (globalThis.customElements && !customElements.get("partailor-card")) {
  customElements.define("partailor-card", PartailorCard);
  customElements.define("partailor-card-editor", PartailorCardEditor);
  window.customCards = window.customCards ?? [];
  window.customCards.push({ type: "partailor-card", name: "Partailor", description: TEXT[String(navigator.language).startsWith("de") ? "de" : "en"].description, preview: true, documentationURL: "https://github.com/dhirschi/partailor" });
}
