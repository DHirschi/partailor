/**
 * "What's new": a few short sentences per update, for users, in English and German. Newest first; add an entry
 * with every update that changes something users notice. The app shows the entries a user has not seen yet once
 * after an update (not on the very first visit), and the help lists the recent ones.
 */
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

export interface Change {
  /** Date of the update, YYYY-MM-DD, with "-2", "-3" … for a further update on the same day; also orders the entries. */
  id: string;
  en: string[];
  de: string[];
}

export const CHANGES: Change[] = [
  {
    id: "2026-12-25-2",
    en: ["When an AI only writes code into its answer, as small local models often do, take it with “Use this code”.", "When a change breaks the part, “Undo last change” brings back the last version that worked, and can itself be undone.", "“Fits in this part” now also lists the gap of lids and dividers and the thread of the screw jar, with a test piece for printed parts.", "On phones and tablets the buttons used most are larger: plus and minus, undo, ratings and tools.", "Home Assistant add-on with several Bambu Lab printers: the material comes from the AMS of the printer chosen in the profile (⚙︎ → AMS to change it).", "Home Assistant add-on: Partailor stops briefly during a Home Assistant backup, so the copy of your parts is always complete.", "AI assistants (MCP) can open parts from your library and work on them, if you allow it (⚙︎ → AI assistants → May read my parts). Parts they save now have a picture.", "The 3D view works by keyboard: arrow keys turn it, + and − zoom, 0 resets it. Templates say when a size grows because a screw or shaft needs more room.", "Another nozzle than 0.4 mm? Choose it next to the material: 0.2, 0.6 and 0.8 mm have their own fits, layer heights, weight and print time.", "My parts: Compare versions puts any two versions of a part side by side and shows only what differs.", "My parts: Select puts several parts on the plate at once, or downloads them as a ZIP with one 3MF each, all with today's fits.", "Check no longer marks the screw jar's thread and rounded tips as overhangs or thin walls.", "The way back from a broken part still works after reloading the page.", "Other AI: answers with two parts at once no longer end in an error.", "Your own materials, such as PETG-CF or a brand's PLA Matt: pick “Own material …” in the material list. Each has its own fits, and if you like its own weight and price.", "The code editor has colours, line numbers and find and replace. Lines with an error are marked, and a tap on the message takes you there. While you type it suggests names and parameters, also from the libraries a part includes, and the arrows beside the lines fold blocks.", "Each printer can have its own price, life and upkeep for the print costs (Settings → Printers). The general values stay for all others.", "Bring your own OpenSCAD libraries (Settings → OpenSCAD libraries): single files or a ZIP, usable in every part with include. Export packs them along, and you decide for each whether the AI may use it.", "Ball bearings, disc magnets and battery cells (now also coin cells) by name: pick the size from a list in the templates and under Adapt an STL, where bearings are new. In your own code, stock_hole(\"608\") cuts the pocket.", "The AI design with Claude now uses Opus 5.6 and Sonnet 5.6, at the same price; your choice moves along.", "Test pieces of a fit can be rated too, under “Fits in this part” or when Partailor asks after the download, so the profile learns before the big print. The ratings are listed under Clearances and fit code."],
    de: ["Schreibt eine KI den Code nur in ihre Antwort, wie es kleine lokale Modelle oft tun, holst du ihn mit „Diesen Code übernehmen“ in den Editor.", "Lässt sich ein Teil nach einer Änderung nicht mehr berechnen, bringt „Letzte Änderung zurücknehmen“ den letzten Stand zurück, der funktioniert hat. Auch das lässt sich rückgängig machen.", "„Passungen in diesem Teil“ zeigt jetzt auch den Spalt von Deckeln und Trennern und das Gewinde der Schraubdose, bei gedruckten Teilen mit Probestück.", "Auf Handy und Tablet sind die wichtigsten Knöpfe größer: Plus und Minus, Rückgängig, Bewertung und Werkzeuge.", "Home-Assistant-Add-on mit mehreren Bambu-Lab-Druckern: Das Material kommt aus dem AMS des Druckers, der im Profil gewählt ist (⚙︎ → AMS zum Ändern).", "Home-Assistant-Add-on: Während einer Sicherung durch Home Assistant hält Partailor kurz an, damit die Kopie deiner Teile immer vollständig ist.", "KI-Assistenten (MCP) können Teile aus deiner Bibliothek öffnen und daran weiterarbeiten, wenn du es erlaubst (⚙︎ → KI-Assistenten → Darf meine Teile lesen). Von ihnen gespeicherte Teile haben jetzt ein Bild.", "Die 3D-Ansicht lässt sich per Tastatur bedienen: Pfeiltasten drehen, + und − zoomen, 0 setzt sie zurück. Vorlagen sagen dazu, wenn ein Maß wächst, weil Schraube oder Achse mehr Platz brauchen.", "Eine andere Düse als 0,4 mm? Wähle sie neben dem Material: 0,2, 0,6 und 0,8 mm haben eigene Passungen, Schichthöhen, Gewichts- und Zeitangaben.", "Meine Teile: „Versionen vergleichen“ stellt zwei beliebige Versionen eines Teils nebeneinander und zeigt nur die Unterschiede.", "Meine Teile: „Auswählen“ legt mehrere Teile auf einmal auf die Platte oder lädt sie als ZIP mit je einer 3MF, alle mit den heutigen Passungen.", "„Prüfen“ hält das Gewinde der Schraubdose und abgerundete Spitzen nicht mehr für Überhänge oder dünne Wände.", "Der Weg zurück von einem kaputten Teil klappt auch nach dem Neuladen der Seite.", "Andere KI: Antworten mit zwei Teilen auf einmal enden nicht mehr in einem Fehler.", "Eigene Materialien, etwa PETG-CF oder PLA Matt einer Marke: Wähle „Eigenes Material …“ in der Materialauswahl. Jedes hat eigene Passungen und auf Wunsch eigenes Gewicht und eigenen Preis.", "Der Code-Editor hat Farben, Zeilennummern sowie Suchen und Ersetzen. Zeilen mit Fehlern sind markiert, und ein Tipp auf die Meldung bringt dich hin. Beim Tippen schlägt er Namen und Parameter vor, auch aus den Bibliotheken, die ein Teil einbindet, und die Pfeile neben den Zeilen klappen Blöcke ein.", "Jeder Drucker kann für die Druckkosten eigenen Preis, Lebensdauer und Wartung haben (Einstellungen → Drucker). Für alle anderen gelten weiter die allgemeinen Werte.", "Eigene OpenSCAD-Bibliotheken (Einstellungen → OpenSCAD-Bibliotheken): einzelne Dateien oder ein ZIP, mit include in jedem Teil nutzbar. Beim Exportieren kommen sie mit, und du entscheidest für jede, ob die KI sie nutzen darf.", "Kugellager, Scheibenmagnete und Batterien (jetzt auch Knopfzellen) nach Namen: Die Größe wählst du in den Vorlagen und bei „STL anpassen“ aus einer Liste, Kugellager sind dort neu. Im eigenen Code schneidet stock_hole(\"608\") die Tasche.", "Der KI-Entwurf mit Claude nutzt jetzt Opus 5.6 und Sonnet 5.6, zum gleichen Preis. Deine Auswahl zieht mit um.", "Auch Probestücke einer Passung lassen sich bewerten, unter „Passungen in diesem Teil“ oder wenn Partailor nach dem Download fragt. So lernt das Profil schon vor dem großen Druck. Die Bewertungen stehen unter „Spielmaße und Passungs-Code“."],
  },
  {
    id: "2026-12-25",
    en: [
      "Ratings always reach the right profile: when your clearances changed, a download is saved as a new version. An older version tells you so, and can be shown with its clearances from back then.",
      "Rate printed threads on their own, such as the lid of the screw jar. The thread clearances learn from it.",
      "Parts put on the plate are saved in your library, and after downloading the plate Partailor asks how each one fitted, so series prints count too.",
      "Printers with similar names each keep their own calibration, and renaming a printer takes its calibration along.",
      "Less gets lost: switching templates can be undone, long renders can be stopped, and the profile can take back its last change or start over (Details).",
      "Partailor Server: Log out now ends the login on the server too, and there is Log out everywhere. Logins end after 90 days without use. If you use a password, please log in once more after this update.",
    ],
    de: [
      "Bewertungen landen immer beim richtigen Profil: Haben sich deine Spielmaße geändert, wird ein Download als neue Version gespeichert. Eine ältere Version weist darauf hin und lässt sich mit den Spielmaßen von damals zeigen.",
      "Gedruckte Gewinde kannst du eigens bewerten, etwa den Deckel der Schraubdose. Die Gewinde-Spielmaße lernen daraus.",
      "Teile auf der Platte werden in deiner Bibliothek gespeichert, und nach dem Herunterladen der Platte fragt Partailor bei jedem, wie es gepasst hat. So zählen auch Serien.",
      "Drucker mit ähnlichen Namen behalten jeweils ihre eigene Kalibrierung, und beim Umbenennen eines Druckers kommt sie mit.",
      "Es geht weniger verloren: Ein Vorlagenwechsel lässt sich rückgängig machen, lange Berechnungen lassen sich stoppen, und das Profil kann die letzte Änderung zurücknehmen oder neu beginnen (Details).",
      "Partailor Server: Abmelden beendet die Anmeldung jetzt auch auf dem Server, dazu gibt es Überall abmelden. Anmeldungen enden nach 90 Tagen ohne Nutzung. Mit Passwort meldest du dich nach diesem Update bitte einmal neu an.",
    ],
  },
  {
    id: "2026-12-24",
    en: [
      "Many small fixes from a big test round: slider values survive a reload, every tab keeps its own draft, and nothing is lost when the storage is full or the server cannot save.",
      "Templates stay sound with unusual sizes. A very low shelf bracket now gets one wall screw instead of two overlapping ones. This applies to newly created parts; saved ones stay as they are.",
      "On phones: full screen also works after rotating, the code editor is taller, and the results of Check are no longer covered.",
      "Better with keyboard and screen readers, and the code editor indents with Tab (Escape, then Tab leaves it).",
    ],
    de: [
      "Viele kleine Korrekturen aus einem großen Testlauf: Reglerwerte überstehen das Neuladen, jeder Tab behält seinen eigenen Entwurf, und nichts geht verloren, wenn der Speicher voll ist oder der Server nicht speichern kann.",
      "Vorlagen bleiben auch bei ungewöhnlichen Maßen stabil. Ein sehr niedriger Regalwinkel bekommt jetzt eine Wandschraube statt zwei überlappender. Das gilt für neu erstellte Teile; gespeicherte bleiben, wie sie sind.",
      "Auf dem Handy: Vollbild klappt auch nach dem Drehen, der Code-Editor ist höher, und die Ergebnisse von Prüfen werden nicht mehr verdeckt.",
      "Besser mit Tastatur und Screenreader, und der Code-Editor rückt mit Tab ein (Escape, dann Tab verlässt ihn).",
    ],
  },
  {
    id: "2026-12-21",
    en: [
      "Partailor is in public beta: the Beta badge in the header and the help lead to the feedback form. Parts that are not print-tested yet are marked Beta (snap-lid box, insert and screw calibration, AMS).",
      "Share links from Partailor Server open on Partailor Online, so they also work outside your home network.",
    ],
    de: [
      "Partailor ist in der öffentlichen Beta: Das Beta-Abzeichen in der Kopfzeile und die Hilfe führen zum Feedback-Formular. Noch nicht im Druck getestete Teile sind mit Beta markiert (Dose mit Schnappdeckel, Kalibrierung für Einschmelzmuttern und Schrauben, AMS).",
      "Geteilte Links aus Partailor Server öffnen Partailor Online und funktionieren damit auch außerhalb deines Heimnetzes.",
    ],
  },
  {
    id: "2026-12-20-5",
    en: ["The AI chat shows how to send from the keyboard: Ctrl+Enter (⌘+Enter on a Mac); Enter alone starts a new line."],
    de: ["Der KI-Chat zeigt, wie du per Tastatur sendest: Strg+Enter (⌘+Enter am Mac); Enter allein beginnt eine neue Zeile."],
  },
  {
    id: "2026-12-20-4",
    en: [
      "Small fixes from a usability pass: numbers use your language's decimal separator everywhere (sizes, clearances, costs), template cards no longer show a cut-off line, and the desktop no longer shows the phone's Tools menu.",
      "Calibration says what to rate on each plate: holes, or the nuts on the thread plate.",
      "More room for the sliders: the fit code now sits with the clearances (Profile → Clearances and fit code). On phones the welcome card only shows on the first tab.",
    ],
    de: [
      "Kleine Korrekturen aus einem Bedienungstest: Zahlen nutzen überall das Dezimalkomma (Größe, Spielmaße, Kosten), Vorlagenkarten zeigen keine angeschnittene Zeile mehr, und am Desktop erscheint das Werkzeug-Menü fürs Handy nicht mehr.",
      "Die Kalibrierung sagt je Platte, was du bewertest: Löcher oder bei der Gewinde-Platte die Muttern.",
      "Mehr Platz für die Regler: Der Passungs-Code steht jetzt bei den Spielmaßen (Profil → Spielmaße und Passungs-Code). Auf dem Handy erscheint die Willkommenskarte nur im ersten Tab.",
    ],
  },
  {
    id: "2026-12-20-3",
    en: [
      "Print costs have their own place in the settings: spool prices for every material, electricity and wear, which the app works out from the printer's price and life. They are saved with your library, so every device and the backup have them; prices entered before move there by themselves.",
      "Each printer has its own power for the electricity cost (Settings → Printers). Print settings and the plate show the result, or a link to set costs up.",
    ],
    de: [
      "Die Druckkosten haben einen eigenen Platz in den Einstellungen: Spulenpreise für alle Materialien, Strom und Verschleiß, den die App aus Druckerpreis und Lebensdauer ausrechnet. Sie werden mit deiner Bibliothek gespeichert, also auf allen Geräten und in der Sicherung; schon eingetragene Preise ziehen von selbst um.",
      "Jeder Drucker hat seine eigene Leistung für die Stromkosten (Einstellungen → Drucker). Druckeinstellungen und Platte zeigen das Ergebnis oder einen Link zum Einrichten.",
    ],
  },
  {
    id: "2026-12-20-2",
    en: [
      "Print costs: besides the spool price, enter your electricity price, the printer's power and wear per print hour under Print settings; the part and the plate show the total and what it is made of.",
      "The plate also shows a rough print time.",
    ],
    de: [
      "Druckkosten: Neben dem Spulenpreis kannst du unter Druckeinstellungen Strompreis, Leistung des Druckers und Verschleiß pro Druckstunde eintragen; Teil und Platte zeigen die Summe und woraus sie besteht.",
      "Die Platte zeigt jetzt auch eine grobe Druckzeit.",
    ],
  },
  {
    id: "2026-12-20",
    en: [
      "A calmer look: orange now marks only the part, the main button and your selection; icons share one line style, and cards and buttons have softer corners.",
      "Below Download 3MF, STL, Plate and Share sit side by side in one row.",
    ],
    de: [
      "Ruhigeres Aussehen: Orange markiert nur noch das Teil, den Hauptknopf und deine Auswahl; alle Icons haben einen Linienstil, Karten und Knöpfe weichere Ecken.",
      "Unter „3MF herunterladen“ stehen STL, Platte und Teilen nebeneinander in einer Zeile.",
    ],
  },
  {
    id: "2026-12-15-2",
    en: [
      "After calibrating, the profile shows your fit code. Paste it into Partailor-made models on MakerWorld (Customize → Fit) or into OpenSCAD models with partailor.scad, and they use your clearances.",
    ],
    de: [
      "Nach dem Kalibrieren zeigt das Profil deinen Passungs-Code. In Partailor-Modelle auf MakerWorld (Customize → Fit) oder in OpenSCAD-Modelle mit partailor.scad eingefügt, nutzen sie dein Spiel.",
    ],
  },
  {
    id: "2026-12-15",
    en: [
      "Code → MakerWorld saves your part as one .scad file for MakerWorld's \"Customize\": the fit library is built in, and people there pick their material and tighter or looser fits.",
    ],
    de: [
      "Code → MakerWorld speichert dein Teil als eine einzige .scad-Datei für „Customize“ auf MakerWorld: Die Passungs-Bibliothek ist eingebaut, und dort wählt man Material und engere oder lockerere Passungen.",
    ],
  },
  {
    id: "2026-12-14",
    en: [
      "Your fit profile is now the heart of Partailor: calibrate once, and everything you design fits – here, in OpenSCAD or with your AI assistant.",
      "Under Clearances each value says where it comes from (calibrated, starting value, atlas) and from how many rated prints.",
      "If a fit that used to fit comes out too tight or too loose three prints in a row, Partailor asks whether the nozzle or filament changed.",
      "A material you have not calibrated starts from your calibrated material on the same printer, not from generic values.",
      "Before printing, the part lists its fits with their clearances and marks those not calibrated yet.",
      "Server: AI assistants such as Claude Code, Claude Desktop or Cursor can design with your profile (⚙︎ → AI assistants).",
      "For models from elsewhere the profile shows the hole compensation to set in Bambu Studio or OrcaSlicer.",
    ],
    de: [
      "Dein Passungs-Profil ist jetzt das Herzstück von Partailor: einmal kalibrieren, und alles passt, was du entwirfst – hier, in OpenSCAD oder mit deinem KI-Assistenten.",
      "Unter Spielmaße steht bei jedem Wert, woher er kommt (kalibriert, Startwert, Atlas) und aus wie vielen bewerteten Drucken.",
      "Kommt eine Passung, die gepasst hat, dreimal hintereinander zu eng oder zu locker heraus, fragt Partailor, ob sich Düse oder Filament geändert haben.",
      "Ein noch nicht kalibriertes Material startet mit deinem kalibrierten Material auf demselben Drucker statt mit allgemeinen Werten.",
      "Vor dem Druck listet das Teil seine Passungen mit ihrem Spiel und markiert, was noch nicht kalibriert ist.",
      "Server: KI-Assistenten wie Claude Code, Claude Desktop oder Cursor können mit deinem Profil entwerfen (⚙︎ → KI-Assistenten).",
      "Für Modelle von anderswo zeigt das Profil die Lochkompensation für Bambu Studio oder OrcaSlicer.",
    ],
  },
  {
    id: "2026-12-13-5",
    en: [
      "Home Assistant add-on: with the Bambu Lab integration, Partailor sets the material from the active AMS slot (⚙︎ → AMS to switch it off).",
      "All templates have proper English parameter names.",
    ],
    de: [
      "Home-Assistant-Add-on: Mit der Bambu-Lab-Integration stellt Partailor das Material nach dem aktiven AMS-Fach ein (⚙︎ → AMS zum Abschalten).",
      "Alle Vorlagen haben richtige englische Parameternamen.",
    ],
  },
  {
    id: "2026-12-13-4",
    en: [
      "The calibration plates carry the Partailor mark on a strip at the front.",
      "Partailor is a hobby project: free, without ads or tracking. The help now has a link to support it on Ko-fi if you like.",
    ],
    de: [
      "Die Kalibrierplatten tragen vorne auf einem Streifen das Partailor-Zeichen.",
      "Partailor ist ein Hobbyprojekt: kostenlos, ohne Werbung und ohne Tracking. In der Hilfe gibt es jetzt einen Link, um es auf Ko-fi zu unterstützen, wenn du magst.",
    ],
  },
  {
    id: "2026-12-13-3",
    en: [
      "Calibrate heat-set inserts and screw holes: Calibrate → “Heat-set inserts” or “Screws” prints a row of seven holes per size; the best one sets the hole for every part.",
      "Snap fits: the new template “Box with snap-on lid”, with hooks sized for your material, removable or permanent.",
      "Measure on a photo: in the AI chat tap 📏 on a photo, mark a bank card or a ruler as scale and tap two points; the length goes into your measurements.",
    ],
    de: [
      "Einschmelzmuttern und Schraublöcher kalibrieren: Kalibrieren → „Einschmelzmuttern“ oder „Schrauben“ druckt pro Größe eine Reihe mit sieben Löchern; das beste bestimmt das Loch für alle Teile.",
      "Schnappverbindungen: die neue Vorlage „Dose mit Schnappdeckel“, mit Haken passend zu deinem Material, lösbar oder fest.",
      "Auf dem Foto messen: Im KI-Chat 📏 auf einem Foto antippen, eine Bankkarte oder ein Lineal als Maßstab markieren und zwei Punkte antippen; die Länge landet in deinen Maßen.",
    ],
  },
  {
    id: "2026-12-13-2",
    en: [
      "Server: before every update and database change Partailor keeps a copy of your data, and ⚙︎ offers “Back to the previous version”, with or without the data.",
      "Server: a backup file every night at 3:00 when something changed; ⚙︎ lists the last seven to download or add back.",
      "Opened from outside your home network without a password, Partailor only shows your parts and asks you to set a password.",
      "Instead of a white page after an error: reload, download a backup, report the problem or start on the overview. Old browsers get a clear note.",
      "The chat shows what Claude cost in this conversation and today, and can warn above an amount per day.",
      "The help says it plainly: your parts belong to you.",
      "Partailor Online says it everywhere: your AI key stays in your browser and never reaches a Partailor server.",
      "The help explains both AI ways (API key and chat subscription) in both editions, plus the new backups.",
      "Server: the help says it clearly: Partailor is made for your home network; from outside, use a VPN instead of port forwarding.",
    ],
    de: [
      "Server: Vor jedem Update und jeder Datenbank-Änderung legt Partailor eine Kopie deiner Daten an, und ⚙︎ bietet „Zurück zur vorherigen Version“, mit oder ohne die Daten.",
      "Server: jede Nacht um 3 Uhr eine Sicherungsdatei, wenn sich etwas geändert hat; ⚙︎ listet die letzten sieben zum Herunterladen oder Ergänzen.",
      "Von außerhalb des Heimnetzes ohne Passwort geöffnet, zeigt Partailor deine Teile nur an und bittet dich, ein Passwort festzulegen.",
      "Statt einer weißen Seite nach einem Fehler: neu laden, Sicherung herunterladen, Problem melden oder auf der Übersicht starten. Zu alte Browser bekommen einen klaren Hinweis.",
      "Der Chat zeigt, was Claude in diesem Gespräch und heute gekostet hat, und kann ab einem Betrag pro Tag warnen.",
      "Die Hilfe sagt es klar: Deine Teile gehören dir.",
      "Partailor Online sagt es überall: Dein KI-Schlüssel bleibt in deinem Browser und erreicht nie einen Partailor-Server.",
      "Die Hilfe erklärt beide KI-Wege (API-Key und Chat-Abo) in beiden Editionen, dazu die neuen Sicherungen.",
      "Server: Die Hilfe sagt es klar: Partailor ist fürs Heimnetz gemacht; von unterwegs besser über ein VPN statt über eine Portweiterleitung.",
    ],
  },
  {
    id: "2026-12-13",
    en: [
      "Partailor Online on iPhone and iPad warns about Safari's 7-day rule and helps you move to the Home Screen app with a backup.",
      "A warning when Partailor Online was opened inside Instagram, Facebook or another app, whose browser may lose saved parts.",
      "Settings: delete all data in this browser, report a problem, and (online) how to run Partailor on your own server.",
      "When a Claude model is retired, the chat switches to the next one on its own; with none left, it says what to do.",
      "Partailor Online offers to reload when a new version is ready, and lists the open-source licenses it uses.",
    ],
    de: [
      "Partailor Online auf iPhone und iPad warnt vor der 7-Tage-Regel von Safari und hilft beim Umzug in die App vom Home-Bildschirm per Sicherung.",
      "Ein Hinweis, wenn Partailor Online in Instagram, Facebook oder einer anderen App geöffnet wurde, deren Browser gespeicherte Teile verlieren kann.",
      "Einstellungen: alle Daten in diesem Browser löschen, ein Problem melden und (online) wie Partailor auf dem eigenen Server läuft.",
      "Wird ein Claude-Modell abgeschaltet, wechselt der Chat selbst zum nächsten; gibt es keins mehr, sagt er, was zu tun ist.",
      "Partailor Online bietet an, neu zu laden, sobald eine neue Version bereitsteht, und listet die verwendeten Open-Source-Lizenzen.",
    ],
  },
  {
    id: "2026-12-12",
    en: [
      "More security: the server only accepts changes from its own pages, and pages get a strict security policy.",
      "Touch screens: sliders have a bigger handle; small buttons and links are easier to hit.",
      "Stronger colours for orange and grey text; screen readers find the main areas.",
    ],
    de: [
      "Mehr Sicherheit: Der Server nimmt Änderungen nur von seinen eigenen Seiten an, und die Seiten bekommen strenge Sicherheitsregeln.",
      "Touchscreens: Schieberegler haben einen größeren Griff, kleine Knöpfe und Links sind leichter zu treffen.",
      "Kräftigeres Orange und Grau; Screenreader finden die Hauptbereiche.",
    ],
  },
];

const KEY = storageKey("seenChanges");

/** Entries newer than the last one seen. A first visit sees nothing, it only remembers the newest entry. */
export function unseenChanges(store?: Storage, changes: Change[] = CHANGES): Change[] {
  const seen = readJson<string | null>(KEY, null, store);
  const newest = changes[0]?.id;
  if (!newest) return [];
  if (seen === null) {
    writeJson(KEY, newest, store);
    return [];
  }
  return changes.filter((c) => c.id > seen);
}

export function markChangesSeen(store?: Storage, changes: Change[] = CHANGES) {
  if (changes[0]) writeJson(KEY, changes[0].id, store);
}
