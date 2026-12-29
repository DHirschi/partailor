/**
 * What Partailor shows on a Home Assistant dashboard (add-on only): the prints that wait for a rating and the state of
 * the profile, for the card (homeassistant/card) and as two sensors.
 *
 * The card talks to `/api/card` through Ingress, like the sidebar. It is installed and updated on its own, so what
 * these routes answer must stay valid for older cards: add fields, never rename or remove them.
 *
 * The sensors are off until switched on. Home Assistant forgets states it was only told about when it restarts, so
 * they are told again every minute.
 */
import { calibrationState, detectFits, FITS, MATES, nozzleOf, parseCustomizer, parseTranslations, sameMaterialName, type Fit, type FitProfile, type Mate } from "@partailor/core";
import type { FastifyInstance } from "fastify";
import { amsMaterial, filamentFor, readAms, type AmsReading } from "./ams.js";
import type { Store } from "./library/store.js";
import { API, RATINGS, type AskOptions, type PrintAsker, type Rating } from "./printask.js";
import { readPrints, type PendingPrint } from "./prints.js";
import { readSettings, writeSettings } from "./settings.js";

/** Without a printer that says when it is done, a print is asked about after this time; as in the web app (reminders.ts). */
const ASK_AFTER = 2 * 60 * 60 * 1000;
/** So long a printer that is still printing is waited for. */
const MAX_WAIT = 24 * 60 * 60 * 1000;
/** Several dashboards ask at once; Home Assistant need not be read for each. */
const AMS_FRESH_MS = 15_000;
const TICK_MS = 60_000;

type Lang = "en" | "de";
const langOf = (v: unknown): Lang => (v === "de" ? "de" : "en");

/** One fit the user can name when a part was too tight or too loose: `names` are the parameters that use it. */
export interface CardFit {
  fit: Fit;
  mate: Mate;
  names: string[];
}
export interface CardPrint {
  partId: string;
  n: number;
  name: string;
  /** Exported then (ms). */
  at: number;
  /** The printer was done then (ISO), when it says so. */
  finished?: string;
  /** Path of the picture, relative to Partailor's address. */
  thumbnail?: string;
  /** A test piece: its size (mm) and fit. */
  probe?: { size: number[]; fit: string; mate: string };
  /** The different fits of the part; with more than one, "too tight" and "too loose" need one of them. */
  fits: CardFit[];
  /** Answered on the phone, but not yet for which fit. */
  rating?: "tight" | "loose";
}
export interface CardState {
  prints: CardPrint[];
  profile: { printer: string; material: string; nozzle: number; calibration: "none" | "partial" | "full"; ratings: number } | null;
  /** Names to choose from in the card's editor. */
  printers: string[];
}

/** The fits of a part, equal ones once: a rating says nothing about which of two equal ones it was. */
export function cardFits(code: string, values: Record<string, unknown>, lang: string): CardFit[] {
  const tr = parseTranslations(code, lang);
  const out: CardFit[] = [];
  for (const { name, fit, mate } of detectFits(parseCustomizer(code), values as never, code)) {
    const label = tr[name] ?? name.replaceAll("_", " ");
    const same = out.find((f) => f.fit === fit && f.mate === mate);
    if (same) same.names.push(label);
    else out.push({ fit, mate, names: [label] });
  }
  return out;
}

const lastChange = (p: FitProfile) => [...Object.values(p.calibratedAt), p.history?.at(-1)?.at].filter((x): x is string => typeof x === "string").sort().at(-1) ?? "";

export class HaCard {
  private ams: { at: number; reading: Promise<AmsReading> } | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private store: Store,
    private asker: PrintAsker,
    private opts: AskOptions = {},
    private warn: (message: string) => void = () => {},
  ) {}

  private get env() {
    return this.opts.env ?? process.env;
  }
  private get fetch() {
    return this.opts.fetch ?? fetch;
  }

  start() {
    if (!this.asker.available) return;
    this.timer = setInterval(() => void this.publish(), TICK_MS);
    this.timer.unref();
    void this.publish();
  }
  stop() {
    clearInterval(this.timer);
  }

  private reading(): Promise<AmsReading> {
    if (!this.ams || Date.now() - this.ams.at > AMS_FRESH_MS) this.ams = { at: Date.now(), reading: readAms(this.env, this.fetch) };
    return this.ams.reading;
  }

  async state(lang: string, printer?: string): Promise<CardState> {
    const ams = await this.reading();
    const profiles = this.store.listProfiles();
    const { prints } = readPrints();
    const now = Date.now();
    const doing = new Map<string, boolean>();
    const printing = (name: string) => {
      if (!doing.has(name)) {
        const answer = filamentFor(ams, name);
        doing.set(name, answer.available && answer.print?.state === "printing");
      }
      return doing.get(name)!;
    };
    const due = (p: PendingPrint) => !!p.asked || (now - p.at >= ASK_AFTER && !(printing(p.printer) && now - p.at < MAX_WAIT));
    const open = prints
      .filter((p) => (printer === undefined || p.printer === printer) && due(p))
      .sort((a, b) => (b.asked ? Date.parse(b.asked.at) : b.at) - (a.asked ? Date.parse(a.asked.at) : a.at));
    const newest = [...prints].sort((a, b) => b.at - a.at)[0]?.printer;
    const recent = [...profiles].sort((a, b) => lastChange(b).localeCompare(lastChange(a)));
    const shown = this.profile(recent, printer ?? newest ?? recent[0]?.printer, ams);
    return {
      prints: open.flatMap((p) => this.print(p, lang) ?? []),
      profile: shown
        ? {
            printer: shown.printer,
            material: shown.ownMaterial ?? shown.material,
            nozzle: nozzleOf(shown),
            calibration: calibrationState(shown),
            ratings: this.store.profileFeedback(shown.id).length + this.store.probeRatings(shown.id).filter((r) => !r.held).length,
          }
        : null,
      printers: [...new Set([...profiles.map((p) => p.printer), ...prints.map((p) => p.printer)])].sort(),
    };
  }

  /** The profile in use: the one for the filament in the AMS, else the one changed last. */
  private profile(recent: FitProfile[], printer: string | undefined, ams: AmsReading): FitProfile | undefined {
    const own = recent.filter((p) => p.printer === printer);
    const loaded = amsMaterial(ams, printer, this.store.listMaterials());
    return (
      (loaded && (own.find((p) => (loaded.ownMaterial === undefined ? p.ownMaterial === undefined && p.material === loaded.material : sameMaterialName(p.ownMaterial, loaded.ownMaterial))) ?? own.find((p) => p.material === loaded.material))) ??
      own[0]
    );
  }

  /** Undefined when the part was deleted meanwhile: nothing left to rate. */
  private print(p: PendingPrint, lang: string): CardPrint | undefined {
    const base = { partId: p.partId, n: p.n, name: p.name, at: p.at, ...(p.asked ? { finished: p.asked.at } : {}), ...(p.rating ? { rating: p.rating } : {}) };
    if (p.probe) return { ...base, probe: { size: p.probe.use.size, fit: p.probe.use.fit, mate: p.probe.use.mate }, fits: [] };
    const version = this.store.getVersion(p.partId, p.n);
    if (!version) return undefined;
    const picture = this.store.thumbnail(p.partId, p.n) ? { thumbnail: `api/parts/${encodeURIComponent(p.partId)}/versions/${p.n}/thumbnail.png` } : {};
    return { ...base, ...picture, fits: cardFits(version.code, version.values as never, lang) };
  }

  sensors() {
    return { available: this.asker.available, enabled: this.asker.available && !!readSettings().haSensors };
  }
  async setSensors(enabled: boolean, lang: Lang) {
    const { haSensors: _old, ...rest } = readSettings();
    writeSettings({ ...rest, ...(enabled ? { haSensors: { lang } } : {}) });
    if (enabled) return this.publish();
    await Promise.all(["partailor_open_ratings", "partailor_profile"].map((id) => this.tell("DELETE", id)));
  }

  /** Tells Home Assistant the sensors' values, if they are switched on. */
  async publish(): Promise<void> {
    const lang = readSettings().haSensors?.lang;
    if (!this.asker.available || !lang) return;
    try {
      const { prints, profile } = await this.state(lang);
      const de = lang === "de";
      await this.tell("POST", "partailor_open_ratings", {
        state: String(prints.length),
        attributes: { friendly_name: de ? "Partailor offene Bewertungen" : "Partailor open ratings", icon: "mdi:printer-3d-nozzle-alert", state_class: "measurement", parts: prints.map((p) => p.name || (de ? "Probestück" : "Test piece")).slice(0, 20) },
      });
      await this.tell("POST", "partailor_profile", {
        state: profile?.calibration ?? "none",
        attributes: { friendly_name: de ? "Partailor Profil" : "Partailor profile", icon: "mdi:tune-vertical", ...(profile ? { printer: profile.printer, material: profile.material, nozzle: profile.nozzle, ratings: profile.ratings } : {}) },
      });
    } catch (e) {
      this.warn(`sensors: ${(e as Error).message}`);
    }
  }
  private async tell(method: "POST" | "DELETE", id: string, body?: unknown) {
    const res = await this.fetch(`${API}/states/sensor.${id}`, {
      method,
      headers: { Authorization: `Bearer ${this.env.SUPERVISOR_TOKEN}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok && !(method === "DELETE" && res.status === 404)) throw new Error(`Home Assistant answered ${res.status}`);
  }
}

export async function registerCardRoutes(app: FastifyInstance, store: Store, asker: PrintAsker, opts: AskOptions = {}): Promise<HaCard> {
  const card = new HaCard(store, asker, opts, (m) => app.log.warn(m));
  card.start();
  app.addHook("onClose", async () => card.stop());

  app.get<{ Querystring: { lang?: unknown; printer?: unknown } }>("/api/card", async (req, reply) => {
    if (!asker.available) return reply.code(409).send({ error: "not_addon" });
    const { lang, printer } = req.query;
    return card.state(langOf(lang), typeof printer === "string" && printer ? printer : undefined);
  });

  /** `fit` and `mate`: which one it was; `fit: null`: the part as a whole. */
  app.post<{ Body: { partId?: unknown; n?: unknown; rating?: unknown; fit?: unknown; mate?: unknown } }>("/api/card/rate", async (req, reply) => {
    if (!asker.available) return reply.code(409).send({ error: "not_addon" });
    const { partId, n, rating, fit, mate } = req.body ?? {};
    const named = fit !== undefined && fit !== null;
    if (typeof partId !== "string" || !Number.isInteger(n) || !RATINGS.includes(rating as Rating) || (named && !(FITS.includes(fit as Fit) && MATES.includes(mate as Mate)))) return reply.code(400).send({ error: "invalid_rating" });
    const print = readPrints().prints.find((p) => p.partId === partId && p.n === n);
    // Answered meanwhile, on the phone or in Partailor.
    if (!print) return reply.code(404).send({ error: "not_open" });
    if (!asker.rate(print, rating as Rating, named ? { fit: fit as Fit, mate: mate as Mate } : (fit as null | undefined))) return reply.code(422).send({ error: "which_fit" });
    asker.close(partId, n as number);
    void card.publish();
    return { ok: true };
  });

  app.get("/api/card/sensors", async () => card.sensors());
  app.put<{ Body: { enabled?: unknown; lang?: unknown } }>("/api/card/sensors", async (req, reply) => {
    if (!asker.available) return reply.code(409).send({ error: "not_addon" });
    const { enabled, lang } = req.body ?? {};
    if (typeof enabled !== "boolean") return reply.code(400).send({ error: "invalid" });
    try {
      await card.setSensors(enabled, langOf(lang));
    } catch (e) {
      // Switched off all the same: Home Assistant drops them with its next restart.
      app.log.warn(`sensors: ${(e as Error).message}`);
    }
    return card.sensors();
  });
  return card;
}
