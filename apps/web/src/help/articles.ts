/**
 * The help ("Wissen" / "How it works"): which articles there are. The texts are in articles/<id>.<en|de>.md and load
 * only when the help opens (texts.ts). A new feature gets an article, or a line in an existing one, in both languages.
 */
import { STATIC } from "../mode";
import type { SettingsFocus } from "../components/SettingsDialog";

export type Edition = "server" | "online";
export const THIS_EDITION: Edition = STATIC ? "online" : "server";

export const GROUPS = ["start", "fits", "design", "print", "parts", "trouble"] as const;
export type Group = (typeof GROUPS)[number];

/**
 * Where "Show me" leads: a pane, a section of the settings, the calibration, or an element of the "Adjust" view by its
 * data-testid.
 */
export type HelpTarget = `pane:${"chat" | "templates" | "library" | "code"}` | `settings:${SettingsFocus}` | "calibrate" | `at:${string}`;

export interface Article {
  id: string;
  group: Group;
  /** Only in this edition; absent: in both. */
  edition?: Edition;
  /** Words people search for that are not in the text. */
  find: { en: string; de: string };
  show?: HelpTarget;
  /** "See also": ids of other articles. */
  see: string[];
}

export const ARTICLES: readonly Article[] = [
  { id: "first-part", group: "start", find: { en: "begin start introduction tutorial how", de: "anfangen einstieg einführung anleitung start" }, show: "at:profile", see: ["calibrate", "templates", "fits"] },
  { id: "calibrate", group: "start", find: { en: "calibration tolerance clearance hole plate peg", de: "kalibrierung toleranz spielmaß lochplatte stift" }, show: "calibrate", see: ["fits", "screws-threads", "ratings"] },
  { id: "editions", group: "start", find: { en: "privacy data cloud install docker add-on phone app password offline", de: "datenschutz daten cloud installieren docker add-on handy passwort offline" }, see: ["backup", "ai"] },

  { id: "fits", group: "fits", find: { en: "tolerance clearance gap tight interference", de: "toleranz passung spalt eng fest stramm presssitz" }, show: "at:profile", see: ["calibrate", "test-pieces", "stock"] },
  { id: "test-pieces", group: "fits", find: { en: "sample coupon trial tolerance", de: "probe muster testen toleranz teststück" }, show: "at:probe", see: ["ratings", "calibrate", "plate"] },
  { id: "ratings", group: "fits", find: { en: "feedback learn improve history undo reset", de: "rückmeldung lernen verbessern verlauf rückgängig zurücksetzen" }, show: "at:profile", see: ["test-pieces", "calibrate", "trouble"] },
  { id: "screws-threads", group: "fits", find: { en: "bolt nut m3 m4 m5 brass insert screw hole", de: "bolzen mutter m3 m4 m5 messing schraubloch gewindeeinsatz" }, show: "calibrate", see: ["calibrate", "adapt-stl"] },

  { id: "other-tools", group: "fits", find: { en: "claude chatgpt gemini open maker 3d builds fusion ai export clearance copy", de: "claude chatgpt gemini open maker 3d builds fusion ki spielmaße kopieren fremd" }, show: "at:other-tools", see: ["calibrate", "ratings", "chat-subscription"] },

  { id: "templates", group: "design", find: { en: "model preset customise parameter size", de: "modell anpassen parameter maß größe schieberegler" }, show: "pane:templates", see: ["stock", "ai", "fits"] },
  { id: "ai", group: "design", find: { en: "claude openai gemini mistral ollama chat picture cost price model", de: "claude openai gemini mistral ollama chat bild kosten preis modell künstliche intelligenz" }, show: "pane:chat", see: ["chat-subscription", "assistants", "trouble"] },
  { id: "chat-subscription", group: "design", find: { en: "free claude chatgpt gemini copy paste", de: "kostenlos gratis kopieren einfügen abonnement" }, show: "pane:chat", see: ["ai", "code"] },
  { id: "adapt-stl", group: "design", find: { en: "import file mesh 3mf thingiverse printables makerworld drill fit check", de: "importieren datei netz 3mf thingiverse printables makerworld bohren loch passungscheck" }, show: "pane:templates", see: ["stock", "check", "fits"] },
  { id: "stock", group: "design", find: { en: "608 cr2032 aa aaa 18650 coin cell standard parts", de: "608 cr2032 aa aaa 18650 knopfzelle normteile akku lager" }, show: "pane:templates", see: ["fits", "adapt-stl", "templates"] },
  { id: "code", group: "design", find: { en: "openscad scad library bosl2 editor include error", de: "openscad scad bibliothek bosl2 editor einbinden fehler programmieren" }, show: "pane:code", see: ["share", "templates"] },

  { id: "export", group: "print", find: { en: "download slicer bambu orca prusa cura layer walls infill supports", de: "herunterladen download slicer bambu orca prusa cura schichthöhe wände füllung stützen" }, show: "at:print-settings", see: ["plate", "check", "costs"] },
  { id: "plate", group: "print", find: { en: "bed several copies count arrange", de: "druckbett mehrere kopien anzahl anordnen stückzahl" }, show: "at:plate-add", see: ["several", "export"] },
  { id: "check", group: "print", find: { en: "section overhang support wall thickness distance keyboard 3d view", de: "querschnitt überhang stützen wandstärke abstand tastatur 3d ansicht nachmessen" }, show: "at:tool-check", see: ["export", "trouble"] },
  { id: "printer-material", group: "print", find: { en: "filament pla petg abs asa tpu bambu p2s 0.6 build volume", de: "filament pla petg abs asa tpu bambu p2s 0,6 bauraum" }, show: "at:profile", see: ["calibrate", "ams", "costs"] },
  { id: "costs", group: "print", find: { en: "price money electricity power weight time", de: "preis geld strom gewicht zeit euro" }, show: "settings:costs", see: ["export", "printer-material"] },
  { id: "ams", group: "print", edition: "server", find: { en: "bambu spool filament home assistant", de: "bambu spule filament home assistant" }, show: "settings:ams", see: ["ha-dashboard", "printer-material"] },
  { id: "ha-dashboard", group: "print", edition: "server", find: { en: "home assistant hacs lovelace dashboard card widget sensor automation rate", de: "home assistant hacs lovelace dashboard karte widget sensor automation bewerten" }, show: "settings:ams", see: ["ams", "first-part"] },

  { id: "versions", group: "parts", find: { en: "history difference tag duplicate library", de: "verlauf unterschied tag duplizieren bibliothek stand" }, show: "pane:library", see: ["several", "share"] },
  { id: "several", group: "parts", find: { en: "batch zip bulk multiple", de: "stapel zip mehrfach auswahl" }, show: "pane:library", see: ["plate", "versions"] },
  { id: "share", group: "parts", find: { en: "link qr code send friend makerworld file", de: "link qr-code senden freunde weitergeben makerworld datei" }, show: "at:share", see: ["code", "backup"] },
  { id: "backup", group: "parts", find: { en: "restore save data move export safari lost", de: "backup wiederherstellen daten umzug umziehen safari weg verloren" }, show: "settings:backup", see: ["editions", "trouble"] },
  { id: "assistants", group: "parts", edition: "server", find: { en: "mcp claude code cursor desktop token", de: "mcp claude code cursor desktop token" }, show: "settings:mcp", see: ["ai"] },

  { id: "trouble", group: "trouble", find: { en: "error problem broken slow stuck too tight too loose missing gone", de: "fehler problem kaputt langsam hängt zu eng zu locker weg verschwunden update" }, see: ["ratings", "backup", "code"] },
];

/** The articles of an edition, in order. */
export const articlesOf = (edition: Edition = THIS_EDITION): Article[] => ARTICLES.filter((a) => !a.edition || a.edition === edition);
export const findArticle = (id: string | undefined, edition: Edition = THIS_EDITION): Article | undefined => articlesOf(edition).find((a) => a.id === id);
