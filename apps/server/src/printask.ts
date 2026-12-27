/**
 * "How did it fit?" on the phone (Home Assistant add-on only): when the printer is done, Home Assistant's app shows a
 * notification with "Fits", "Too tight" and "Too loose", and the answer goes straight into the part's ratings.
 *
 * Nothing is sent before the user has chosen a phone under ⚙︎ → AMS. The print's end comes from the same states as the
 * filament (ams.ts). Notifications go out through the service notify.mobile_app_<phone>; the answer comes back as the
 * event "mobile_app_notification_action" on Home Assistant's websocket.
 *
 * A part can have several fits. "Fits" then counts for the part as a whole, but what was too tight has to be said in
 * Partailor: the answer is kept, and a second notification leads there. (A button that opens a page would be shorter,
 * but it sends no event, and on iPhones it is reported not to open anything.)
 */
import { randomBytes } from "node:crypto";
import { detectFits, parseCustomizer, type DetectedFit } from "@partailor/core";
import type { FastifyInstance } from "fastify";
import { filamentFor, readAms } from "./ams.js";
import { homeAssistant } from "./homeassistant.js";
import type { Store } from "./library/store.js";
import { addPrints, changePrints, checkPrint, closePrints, finishedPrints, readPrints, type PendingPrint } from "./prints.js";
import { readSettings, writeSettings } from "./settings.js";

export const API = "http://supervisor/core/api";
const SOCKET = "ws://supervisor/core/websocket";
const EVENT = "mobile_app_notification_action";
const TICK_MS = 60_000;
const PHONE = /^mobile_app_[a-z0-9_]+$/;

export type Rating = "fits" | "tight" | "loose";
export const RATINGS: readonly Rating[] = ["fits", "tight", "loose"];
type Lang = "en" | "de";

const TEXT = {
  en: {
    title: "How did it fit?",
    fits: "Fits",
    tight: "Too tight",
    loose: "Too loose",
    done: (name: string) => `“${name}” is printed.`,
    several: (n: number) => `${n} parts are printed. Tap to rate them in Partailor.`,
    probe: (size: string) => `Your test piece (${size} mm) is printed.`,
    which: (name: string, rating: string) => `“${name}”: ${rating}. Tap to say in Partailor which fit it was.`,
    test: "This is how Partailor asks after a print. Tap an answer to test it.",
  },
  de: {
    title: "Wie hat es gepasst?",
    fits: "Passt",
    tight: "Zu eng",
    loose: "Zu locker",
    done: (name: string) => `„${name}“ ist fertig gedruckt.`,
    several: (n: number) => `${n} Teile sind fertig gedruckt. Tippe hier, um sie in Partailor zu bewerten.`,
    probe: (size: string) => `Dein Probestück (${size} mm) ist fertig gedruckt.`,
    which: (name: string, rating: string) => `„${name}“: ${rating}. Tippe hier und wähle in Partailor, welche Passung es war.`,
    test: "So fragt Partailor nach einem Druck. Tippe zum Testen auf eine Antwort.",
  },
} satisfies Record<Lang, unknown>;

/** The one fit a part has, for a rating that says nothing more; undefined when there are several, or none to be seen. */
export function onlyFit(fits: DetectedFit[]): Pick<DetectedFit, "fit" | "mate"> | undefined {
  const [first] = fits;
  return first && fits.every((f) => f.fit === first.fit && f.mate === first.mate) ? { fit: first.fit, mate: first.mate } : undefined;
}

export interface AskOptions {
  env?: NodeJS.ProcessEnv;
  fetch?: typeof fetch;
  /** For tests. */
  socket?: (url: string) => WebSocket;
}

export class PrintAsker {
  private socket: WebSocket | undefined;
  private ready = false;
  private heard = 0;
  private id = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  private busy = false;
  private stopped = false;
  private panel: string | undefined;
  private testing: { key: string; answer?: Rating } | undefined;

  constructor(
    private store: Store,
    private opts: AskOptions = {},
    private warn: (message: string) => void = () => {},
  ) {}

  private get token() {
    const env = this.opts.env ?? process.env;
    return homeAssistant(env) ? env.SUPERVISOR_TOKEN : undefined;
  }
  get available() {
    return !!this.token;
  }
  private get settings() {
    const s = readSettings().printAsk;
    return { phones: (Array.isArray(s?.phones) ? s.phones : []).filter((p) => PHONE.test(p)), lang: (s?.lang === "de" ? "de" : "en") as Lang };
  }

  start() {
    if (!this.available) return;
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
    this.connect();
  }
  stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.disconnect();
  }

  private request(url: string, init: { method?: string; body?: unknown } = {}) {
    return (this.opts.fetch ?? fetch)(url, {
      method: init.method ?? "GET",
      headers: { Authorization: `Bearer ${this.token}`, ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      signal: AbortSignal.timeout(10_000),
    });
  }

  /** The phones with Home Assistant's app; undefined when Home Assistant does not answer. */
  async phones(): Promise<string[] | undefined> {
    try {
      const res = await this.request(`${API}/services`);
      if (!res.ok) return undefined;
      const domains = (await res.json()) as { domain?: string; services?: Record<string, unknown> }[];
      return Object.keys(domains.find((d) => d.domain === "notify")?.services ?? {}).filter((s) => PHONE.test(s)).sort();
    } catch {
      return undefined;
    }
  }

  async state() {
    if (!this.available) return { available: false as const };
    const { phones: chosen } = this.settings;
    const found = await this.phones();
    return { available: true as const, reachable: !!found, listening: this.ready, chosen, phones: [...new Set([...(found ?? []), ...chosen])], ...(this.testing?.answer ? { testAnswer: this.testing.answer } : {}) };
  }

  choose(phones: string[], lang: Lang) {
    writeSettings({ ...readSettings(), printAsk: { phones, lang } });
    this.testing = undefined;
    if (phones.length) this.connect();
    else this.disconnect();
  }

  /** Partailor's page in Home Assistant, which is the add-on's name there. Without it a tap only opens the app. */
  private async page(): Promise<string | undefined> {
    if (this.panel) return this.panel;
    try {
      const res = await this.request("http://supervisor/addons/self/info");
      const slug = res.ok ? ((await res.json()) as { data?: { slug?: unknown } }).data?.slug : undefined;
      if (typeof slug === "string" && /^[a-z0-9_-]+$/i.test(slug)) this.panel = `/${slug}`;
    } catch {
      // Not worth failing the question for.
    }
    return this.panel;
  }

  /** True when at least one phone took it. */
  private async send(message: string, data: Record<string, unknown>, title?: string): Promise<boolean> {
    const sent = await Promise.all(
      this.settings.phones.map(async (phone) => {
        try {
          const res = await this.request(`${API}/services/notify/${phone}`, { method: "POST", body: { message, ...(title ? { title } : {}), data } });
          if (!res.ok) this.warn(`notify.${phone}: ${res.status}`);
          return res.ok;
        } catch (e) {
          this.warn(`notify.${phone}: ${(e as Error).message}`);
          return false;
        }
      }),
    );
    return sent.includes(true);
  }
  private async ask(key: string, message: string, buttons: boolean): Promise<boolean> {
    const t = TEXT[this.settings.lang];
    const page = await this.page();
    // `url` is read by iPhones, `clickAction` by Android. On an iPhone a plain `url` also opened Partailor when an answer
    // was tapped, so with buttons it is given for the notification itself only ("_"). Android shows three buttons at most.
    return this.send(message, { tag: `partailor-${key}`, ...(page ? { url: buttons ? { _: page } : page, clickAction: page } : {}), ...(buttons ? { actions: RATINGS.map((r) => ({ action: `PARTAILOR_${key}_${r.toUpperCase()}`, title: t[r] })) } : {}) }, t.title);
  }
  /** Rated or put away: not open any more, and no phone asks about it. Returns what was open. */
  close(partId: string, n?: number): PendingPrint[] {
    const gone = closePrints(partId, n);
    // A question about several parts stays until the last one is rated.
    for (const key of new Set(gone.flatMap((p) => (p.asked ? [p.asked.key] : [])))) if (!readPrints().prints.some((p) => p.asked?.key === key)) void this.clear(key);
    return gone;
  }
  /** Takes the question away on every phone. */
  clear(key: string) {
    return this.send("clear_notification", { tag: `partailor-${key}` });
  }

  async test(): Promise<boolean> {
    const key = randomBytes(8).toString("hex");
    this.testing = { key };
    this.connect();
    return this.ask(key, TEXT[this.settings.lang].test, true);
  }

  /** Once a minute: is a printer done with something that was exported here? */
  async tick(): Promise<void> {
    if (this.busy || this.stopped || !this.available) return;
    this.busy = true;
    try {
      // The end is noted without a phone too: the card on the dashboard and the web app show it.
      if (this.settings.phones.length) this.keepAlive();
      const waiting = new Set(readPrints().prints.filter((p) => !p.asked).map((p) => p.printer));
      if (!waiting.size) return;
      const ams = await readAms(this.opts.env ?? process.env, this.opts.fetch ?? fetch);
      if (!ams.available) return;
      for (const printer of waiting) {
        const answer = filamentFor(ams, printer);
        const print = answer.available ? answer.print : undefined;
        const started = readPrints().started[printer];
        // Only an end whose beginning was seen: after a restart of Home Assistant every old end looks new.
        if (print?.state === "printing") {
          if (!started) changePrints((f) => void (f.started[printer] = print.since));
        } else if (started) {
          changePrints((f) => void delete f.started[printer]);
          if (print?.state === "finished") await this.finished(printer, Date.parse(started), print.since);
        }
      }
    } catch (e) {
      this.warn(`print end: ${(e as Error).message}`);
    } finally {
      this.busy = false;
    }
  }

  private async finished(printer: string, started: number, at: string) {
    const done = finishedPrints(readPrints().prints, printer, started);
    if (!done.length) return;
    const key = randomBytes(8).toString("hex");
    const t = TEXT[this.settings.lang];
    const [one] = done;
    const text = done.length > 1 ? t.several(done.length) : one!.probe ? t.probe(one!.probe.use.size.join(" × ")) : t.done(one!.name);
    // Written down first: an answer can be quicker than the last phone.
    changePrints((f) => {
      for (const p of f.prints) if (done.some((d) => d.partId === p.partId && d.n === p.n)) p.asked = { at, key };
    });
    await this.ask(key, text, done.length === 1);
  }

  /** An answer from a phone. */
  async answered(action: unknown): Promise<void> {
    const m = typeof action === "string" ? /^PARTAILOR_([0-9a-f]{16})_(FITS|TIGHT|LOOSE)$/.exec(action) : null;
    if (!m) return;
    const [key, rating] = [m[1]!, m[2]!.toLowerCase() as Rating];
    if (this.testing?.key === key) {
      this.testing.answer = rating;
      await this.clear(key);
      return;
    }
    const print = readPrints().prints.find((p) => p.asked?.key === key);
    // Answered already, on another phone or in Partailor.
    if (!print) return;
    if (this.rate(print, rating)) {
      closePrints(print.partId, print.n);
      await this.clear(key);
      return;
    }
    if (rating === "fits") return;
    changePrints((f) => {
      for (const p of f.prints) if (p.asked?.key === key) p.rating = rating;
    });
    const t = TEXT[this.settings.lang];
    await this.ask(key, t.which(print.name, t[rating]), false);
  }

  /**
   * Saves the rating; false when it has to be asked which fit it was. A part that is gone counts as answered. `about`:
   * the fit the user named, or null for the part as a whole.
   */
  rate(print: PendingPrint, rating: Rating, about?: Pick<DetectedFit, "fit" | "mate"> | null): boolean {
    if (print.probe) {
      const { profileId, use, clearance, part } = print.probe;
      this.store.addProbeRating(profileId, { ...use, clearance, rating, ...(part === undefined ? {} : { part }) });
      return true;
    }
    const version = this.store.getVersion(print.partId, print.n);
    if (!version) return true;
    const fit = about === null ? undefined : (about ?? onlyFit(detectFits(parseCustomizer(version.code), version.values as never, version.code)));
    if (!fit && rating !== "fits" && about === undefined) return false;
    this.store.addFeedback(print.partId, print.n, { rating, ...(fit ?? {}) });
    return true;
  }

  private connect() {
    if (this.socket || this.stopped || !this.available || !this.settings.phones.length) return;
    let socket: WebSocket;
    try {
      socket = this.opts.socket ? this.opts.socket(SOCKET) : new WebSocket(SOCKET);
    } catch {
      return;
    }
    this.socket = socket;
    this.heard = Date.now();
    const gone = () => {
      // The next tick connects again.
      if (this.socket === socket) this.disconnect();
    };
    socket.addEventListener("close", gone);
    socket.addEventListener("error", gone);
    socket.addEventListener("message", (e) => {
      if (this.socket !== socket) return;
      this.heard = Date.now();
      let msg: { type?: string; success?: boolean; event?: { event_type?: string; data?: { action?: unknown } } };
      try {
        msg = JSON.parse(String(e.data));
      } catch {
        return;
      }
      if (msg.type === "auth_required") socket.send(JSON.stringify({ type: "auth", access_token: this.token }));
      else if (msg.type === "auth_ok") {
        this.id = 1;
        socket.send(JSON.stringify({ id: this.id, type: "subscribe_events", event_type: EVENT }));
      } else if (msg.type === "result") this.ready = msg.success === true;
      else if (msg.type === "event" && msg.event?.event_type === EVENT) void this.answered(msg.event.data?.action).catch((err: Error) => this.warn(`answer: ${err.message}`));
    });
  }
  private disconnect() {
    const socket = this.socket;
    this.socket = undefined;
    this.ready = false;
    try {
      socket?.close();
    } catch {
      // Not open yet.
    }
  }
  private keepAlive() {
    if (this.socket && Date.now() - this.heard > 2.5 * TICK_MS) this.disconnect();
    if (this.socket && this.ready) this.socket.send(JSON.stringify({ id: ++this.id, type: "ping" }));
    else this.connect();
  }
}

export async function registerPrintAskRoutes(app: FastifyInstance, store: Store, opts: AskOptions = {}): Promise<PrintAsker> {
  const asker = new PrintAsker(store, opts, (m) => app.log.warn(m));
  asker.start();
  app.addHook("onClose", async () => asker.stop());

  app.get("/api/print-ask", async () => asker.state());
  app.put<{ Body: { phones?: unknown; lang?: unknown } }>("/api/print-ask", async (req, reply) => {
    const { phones, lang } = req.body ?? {};
    if (!asker.available) return reply.code(409).send({ error: "not_addon" });
    if (!Array.isArray(phones) || phones.length > 20 || !phones.every((p) => typeof p === "string" && p.length < 200 && PHONE.test(p))) return reply.code(400).send({ error: "invalid_phones" });
    asker.choose([...new Set(phones as string[])], lang === "de" ? "de" : "en");
    return asker.state();
  });
  app.post("/api/print-ask/test", async (_req, reply) => {
    if (!asker.available) return reply.code(409).send({ error: "not_addon" });
    return (await asker.test()) ? reply.code(202).send({ ok: true }) : reply.code(502).send({ error: "not_sent" });
  });

  // What is open, for every browser; the keys of the questions stay here.
  const open = () => {
    if (!asker.available) return { available: false as const };
    const { prints, closed } = readPrints();
    return { available: true as const, prints: prints.map(({ from: _from, printer: _printer, asked, ...p }) => ({ ...p, ...(asked ? { finished: asked.at } : {}) })), closed };
  };
  app.get("/api/prints", async () => open());
  app.post<{ Body: { printer?: unknown; prints?: unknown } }>("/api/prints", async (req, reply) => {
    const { printer, prints } = req.body ?? {};
    if (!asker.available) return open();
    if (typeof printer !== "string" || !printer.trim() || printer.length > 300 || !Array.isArray(prints) || prints.length > 100) return reply.code(400).send({ error: "invalid_prints" });
    addPrints(prints.map((p) => checkPrint(p, printer)));
    return open();
  });
  app.post<{ Body: { partId?: unknown; n?: unknown } }>("/api/prints/close", async (req, reply) => {
    const { partId, n } = req.body ?? {};
    if (!asker.available) return open();
    if (typeof partId !== "string" || (n !== undefined && !Number.isInteger(n))) return reply.code(400).send({ error: "invalid_print" });
    asker.close(partId, n as number | undefined);
    return open();
  });
  return asker;
}
