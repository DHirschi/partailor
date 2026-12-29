/**
 * "What's new": a few short sentences per update, for users, in English and German. Newest first; add an entry
 * with every update that changes something users notice. The app shows the entries a user has not seen yet once
 * after an update (not on the very first visit), and the help lists the recent ones.
 */
import { findArticle, type Edition } from "./help/articles";
import { storageKey } from "./mode";
import { readJson, writeJson } from "./storage";

export interface Change {
  /** Date of the update, YYYY-MM-DD, with "-2", "-3" … for a further update on the same day; also orders the entries. */
  id: string;
  en: ChangeItem[];
  de: ChangeItem[];
}

/** A sentence, or one with the help article that says more (help/articles.ts). Shown only where that article exists. */
export type ChangeItem = string | { text: string; article: string };

export const CHANGES: Change[] = [
  {
    id: "2026-12-29-4",
    en: [
      { text: "New template “Partailor key tag” (beta): the logo in three colours for your key ring. P, ring and pin are printed one by one and pressed together, so it needs no AMS.", article: "templates" },
      { text: "The help now says to calibrate again after a new hotend or changed slicer settings, too.", article: "calibrate" },
    ],
    de: [
      { text: "Neue Vorlage „Partailor-Anhänger“ (Beta): das Logo in drei Farben für den Schlüsselbund. P, Ring und Stift werden einzeln gedruckt und zusammengedrückt, das geht ohne AMS.", article: "templates" },
      { text: "Die Hilfe rät jetzt auch nach einem neuen Hotend oder geänderten Slicer-Einstellungen zum Neukalibrieren.", article: "calibrate" },
    ],
  },
  {
    id: "2026-12-29-3",
    en: [
      { text: "Now and then the download offers a small test piece to print along, for the fit your profile is least sure about. One tick is enough.", article: "test-pieces" },
      { text: "Three months after a press fit was rated “Fits”, Partailor asks whether it still holds.", article: "ratings" },
      { text: "If several press fits with the same clearance became loose, the profile suggests a slightly tighter one.", article: "ratings" },
    ],
    de: [
      { text: "Ab und zu bietet der Download ein kleines Probestück zum Mitdrucken an, für die Passung, bei der dein Profil am unsichersten ist. Ein Häkchen genügt.", article: "test-pieces" },
      { text: "Drei Monate nachdem du einen Presssitz mit „Passt“ bewertet hast, fragt Partailor, ob er noch hält.", article: "ratings" },
      { text: "Sind mehrere Presssitze mit demselben Spiel locker geworden, schlägt das Profil etwas weniger Spiel vor.", article: "ratings" },
    ],
  },
  {
    id: "2026-12-29-2",
    en: [
      { text: "Plate: the parts now sit in the middle of the bed. On the P1S, P1P, X1 Carbon and X1E they stay out of the corner Bambu Studio blocks.", article: "plate" },
      { text: "The button for the plate is now called “Download whole plate”, so it is not mixed up with the one for a single part.", article: "plate" },
      { text: "On the phone: the controls for section, overhangs and thin walls sit below the model and no longer cover it.", article: "check" },
      { text: "Calibrating always shows the whole test piece, also when a section was open before.", article: "calibrate" },
      { text: "Long part names are no longer cut off after one line in My parts and on the plate.", article: "several" },
      { text: "New in the help: what to do about holes that point sideways while printing.", article: "calibrate" },
    ],
    de: [
      { text: "Platte: Die Teile liegen jetzt in der Mitte des Druckbetts. Bei P1S, P1P, X1 Carbon und X1E bleiben sie aus der Ecke, die Bambu Studio sperrt.", article: "plate" },
      { text: "Der Knopf für die Platte heißt jetzt „Ganze Platte laden“, damit man ihn nicht mit dem für ein einzelnes Teil verwechselt.", article: "plate" },
      { text: "Am Handy: Die Regler für Schnitt, Überhänge und dünne Wände sitzen unter dem Modell und verdecken es nicht mehr.", article: "check" },
      { text: "Beim Kalibrieren siehst du immer das ganze Teststück, auch wenn vorher ein Schnitt offen war.", article: "calibrate" },
      { text: "Lange Namen werden in „Meine Teile“ und auf der Platte nicht mehr nach einer Zeile abgeschnitten.", article: "several" },
      { text: "Neu in der Hilfe: was du bei Löchern tust, die beim Drucken zur Seite zeigen.", article: "calibrate" },
    ],
  },
  {
    id: "2026-12-29",
    en: [
      { text: "Errors in the code now say in plain words what is wrong, such as a missing semicolon or a variable that does not exist.", article: "code" },
      { text: "Calibrating on the phone: the headings sit right above their circles.", article: "calibrate" },
      "Partailor Server: a new password needs at least 10 characters. Yours keeps working, even if it is shorter.",
      { text: "AI assistants find a matching template with much less text, which leaves more room in the chat.", article: "assistants" },
      "The privacy policy of Partailor Online now also covers shared links, problem reports and Ko-fi.",
    ],
    de: [
      { text: "Fehler im Code sagen jetzt auf Deutsch, was nicht stimmt, zum Beispiel ein fehlendes Semikolon oder eine Variable, die es nicht gibt.", article: "code" },
      { text: "Kalibrieren am Handy: Die Überschriften stehen genau über ihren Kreisen.", article: "calibrate" },
      "Partailor Server: Ein neues Passwort braucht mindestens 10 Zeichen. Deins gilt weiter, auch wenn es kürzer ist.",
      { text: "KI-Assistenten finden eine passende Vorlage mit viel weniger Text, das lässt mehr Platz im Chat.", article: "assistants" },
      "Die Datenschutzerklärung von Partailor Online nennt jetzt auch geteilte Links, gemeldete Probleme und Ko-fi.",
    ],
  },
  {
    id: "2026-12-27-4",
    en: [
      { text: "Home Assistant: the new Partailor card shows your last print on the dashboard and asks how it fitted. You install it through HACS.", article: "ha-dashboard" },
      "Phone and computer at the same time: changes to a profile no longer overwrite each other.",
      "Renaming a printer or an own material keeps the ratings of its prints, even if you never calibrated it.",
      { text: "Applying a suggestion no longer loses screw holes you calibrated on another device meanwhile.", article: "calibrate" },
      "Partailor Server closes its database properly when it stops, and in Docker restarts faster.",
    ],
    de: [
      { text: "Home Assistant: Die neue Partailor-Karte zeigt deinen letzten Druck auf dem Dashboard und fragt, wie er gepasst hat. Du installierst sie über HACS.", article: "ha-dashboard" },
      "Handy und Computer gleichzeitig: Änderungen am Profil überschreiben sich nicht mehr.",
      "Drucker oder eigenes Material umbenennen: Die Bewertungen deiner Drucke bleiben, auch wenn du nie kalibriert hast.",
      { text: "Einen Vorschlag übernehmen löscht keine Schraubenlöcher mehr, die du inzwischen auf einem anderen Gerät kalibriert hast.", article: "calibrate" },
      "Partailor Server schließt beim Stoppen seine Datenbank sauber und startet in Docker schneller neu.",
    ],
  },
  {
    id: "2026-12-27-3",
    en: [
      { text: "New here? The start card now leads you from calibrating to the first part and its rating, and ticks off what is done.", article: "first-part" },
      "On a computer Partailor now opens with the templates at first, not with the form for an AI key.",
      "Loads faster on slow connections: the server sends its files compressed.",
      { text: "Home Assistant: the AMS now finds your own materials, such as PETG-CF, by the filament's name. Others you choose once and tap “Always”.", article: "ams" },
      { text: "Several test pieces at once: one button puts all of a part that are not calibrated yet into one 3MF.", article: "test-pieces" },
      { text: "Home Assistant: two sensors for dashboards and automations show open ratings and the state of your profile. Switch them on in the settings.", article: "ha-dashboard" },
      { text: "Home Assistant: Partailor notices the end of a print even while it is not open in a browser and no phone is chosen, and asks when you open it.", article: "ams" },
    ],
    de: [
      { text: "Neu hier? Die Startkarte führt dich jetzt vom Kalibrieren zum ersten Teil und seiner Bewertung und hakt ab, was erledigt ist.", article: "first-part" },
      "Am Computer öffnet Partailor beim ersten Mal die Vorlagen statt des Formulars für einen KI-Schlüssel.",
      "Lädt bei langsamer Verbindung schneller: Der Server schickt seine Dateien komprimiert.",
      { text: "Home Assistant: Das AMS findet jetzt auch deine eigenen Materialien wie PETG-CF am Namen des Filaments. Andere wählst du einmal und tippst auf „Immer“.", article: "ams" },
      { text: "Mehrere Probestücke auf einmal: Ein Knopf packt alle noch nicht kalibrierten eines Teils in eine 3MF.", article: "test-pieces" },
      { text: "Home Assistant: Zwei Sensoren für Dashboards und Automationen zeigen offene Bewertungen und den Stand deines Profils. Du schaltest sie in den Einstellungen ein.", article: "ha-dashboard" },
      { text: "Home Assistant: Partailor merkt sich das Druckende auch, wenn es gerade nicht im Browser offen und kein Handy gewählt ist, und fragt beim nächsten Öffnen.", article: "ams" },
    ],
  },
  {
    id: "2026-12-27-2",
    en: [
      { text: "The fit check now also looks at the depth: it says when a screw cannot get through a hole, or a hole is too shallow for an insert or a bearing. An own diameter such as 6.35 mm is cut exactly.", article: "adapt-stl" },
      { text: "The fit check stays when you change print settings, and on a phone it no longer hides errors and the stop button.", article: "adapt-stl" },
      { text: "3MF files with many parts now open: only a part that is too big itself cannot be chosen.", article: "adapt-stl" },
    ],
    de: [
      { text: "Die Passungsprüfung achtet jetzt auch auf die Tiefe: Sie sagt dir, wenn eine Schraube nicht durch ein Loch kommt oder ein Loch für Einschmelzmutter oder Lager zu flach ist. Ein eigener Durchmesser wie 6,35 mm wird genau geschnitten.", article: "adapt-stl" },
      { text: "Die Passungsprüfung bleibt, wenn du Druckeinstellungen änderst, und verdeckt am Handy keine Fehler und keinen Stopp-Knopf mehr.", article: "adapt-stl" },
      { text: "3MF-Dateien mit vielen Teilen lassen sich öffnen: Nur ein Teil, das selbst zu groß ist, kannst du nicht wählen.", article: "adapt-stl" },
    ],
  },
  {
    id: "2026-12-27",
    en: [
      { text: "Fit check for models from elsewhere: Partailor lists all round holes of a downloaded or AI-made model, says whether your screw, magnet or bearing fits on your printer, and changes them with one tap.", article: "adapt-stl" },
      { text: "“Adapt an STL” now opens 3MF files too. If there are several parts in it, you choose one.", article: "adapt-stl" },
    ],
    de: [
      { text: "Passungs-Check für fremde Modelle: Partailor listet alle runden Löcher eines heruntergeladenen oder von einer KI gemachten Modells auf, sagt dir, ob Schraube, Magnet oder Lager auf deinem Drucker passen, und ändert sie mit einem Tipp.", article: "adapt-stl" },
      { text: "„STL anpassen“ öffnet jetzt auch 3MF-Dateien. Sind mehrere Teile darin, wählst du eins aus.", article: "adapt-stl" },
    ],
  },
  {
    id: "2026-12-26-3",
    en: [
      { text: "Make downloaded models fit: under “Adapt an STL”, tap a hole the model already has and choose what goes in. Equal holes can change together.", article: "adapt-stl" },
      { text: "In Home Assistant, your phone can ask how a print fitted when the printer is done, and you answer in the notification (beta).", article: "ams" },
    ],
    de: [
      { text: "Heruntergeladene Modelle passend machen: Tippe bei „STL anpassen“ auf ein vorhandenes Loch und wähle, was hinein soll. Gleiche Löcher ändern sich auf Wunsch zusammen.", article: "adapt-stl" },
      { text: "In Home Assistant kann dein Handy nach dem Druck fragen, wie es gepasst hat. Du antwortest direkt in der Mitteilung (Beta).", article: "ams" },
    ],
  },
  {
    id: "2026-12-26-2",
    en: [
      { text: "Your fits in Claude, ChatGPT and other programs: “Copy for AI” in the profile gives them your printer's clearances as text.", article: "other-tools" },
      { text: "Rate parts from other programs too, so your profile learns from every print.", article: "other-tools" },
      { text: "In Home Assistant, Partailor asks how a print fitted when your Bambu Lab printer is done, instead of after two hours (beta).", article: "ams" },
      "Stated more clearly: Partailor has not been print-tested yet. Calibrate first, and print a small test piece before a big part.",
    ],
    de: [
      { text: "Deine Passungen in Claude, ChatGPT und Co.: „Für KI kopieren“ im Profil gibt ihnen die Spielmaße deines Druckers als Text.", article: "other-tools" },
      { text: "Bewerte auch Teile aus anderen Programmen. So lernt dein Profil aus jedem Druck.", article: "other-tools" },
      { text: "In Home Assistant fragt Partailor nach der Passung, sobald dein Bambu-Lab-Drucker fertig ist, statt nach zwei Stunden (Beta).", article: "ams" },
      "Klarer gesagt: Partailor ist noch nicht im Druck getestet. Kalibrier zuerst und druck vor einem großen Teil ein kleines Probestück.",
    ],
  },
  {
    id: "2026-12-26",
    en: [
      { text: "New: the “?” at the top explains every function in a few steps. You can search it, and “Show me” takes you to the right place.", article: "first-part" },
      { text: "Choose the nozzle (0.2 to 0.8 mm) and add your own materials such as PETG-CF. Each combination has its own fits.", article: "printer-material" },
      { text: "Small test pieces can be rated too, so your profile learns before the big print.", article: "test-pieces" },
      { text: "My parts: put several parts on the plate or into a ZIP at once, and compare two versions.", article: "several" },
      { text: "Pick ball bearings, magnets and batteries by name instead of measuring them.", article: "stock" },
      { text: "“Undo last change” brings a broken part back. The code editor marks errors, suggests names and takes your own libraries.", article: "code" },
      { text: "AI assistants can work on your parts if you allow it. In Home Assistant, several printers each have their own AMS.", article: "assistants" },
    ],
    de: [
      { text: "Neu: Das „?“ oben erklärt jede Funktion in wenigen Schritten. Du kannst darin suchen, und „Zeig's mir“ bringt dich an die richtige Stelle.", article: "first-part" },
      { text: "Wähle die Düse (0,2 bis 0,8 mm) und leg eigene Materialien wie PETG-CF an. Jede Kombination hat eigene Passungen.", article: "printer-material" },
      { text: "Auch kleine Probestücke lassen sich bewerten. So lernt dein Profil schon vor dem großen Druck.", article: "test-pieces" },
      { text: "Meine Teile: Leg mehrere Teile auf einmal auf die Platte oder in ein ZIP und vergleiche zwei Versionen.", article: "several" },
      { text: "Kugellager, Magnete und Batterien wählst du nach Namen, statt sie nachzumessen.", article: "stock" },
      { text: "„Letzte Änderung zurücknehmen“ rettet ein kaputtes Teil. Der Code-Editor markiert Fehler, schlägt Namen vor und nimmt deine eigenen Bibliotheken.", article: "code" },
      { text: "KI-Assistenten können an deinen Teilen weiterarbeiten, wenn du es erlaubst. In Home Assistant hat bei mehreren Druckern jeder sein eigenes AMS.", article: "assistants" },
    ],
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

/** The points for an edition: those whose article it does not have are about the other one. */
export const shownItems = (items: readonly ChangeItem[], edition?: Edition): { text: string; article?: string }[] =>
  items.map((x) => (typeof x === "string" ? { text: x } : x)).filter((x) => !("article" in x) || !!findArticle(x.article, edition));
