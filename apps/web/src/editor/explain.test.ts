import { beforeAll, describe, expect, it, vi } from "vitest";
import i18n from "../i18n";
import { explain } from "./explain";

// i18n sets the language of the page.
vi.hoisted(() => void Object.assign(globalThis, { document: { documentElement: {} } }));

const say = (text: string) => explain(text, i18n.t.bind(i18n));

// The messages are OpenSCAD's own, copied from real renders; "in line n" is what problemsOf makes of the place.
describe("explain", () => {
  beforeAll(() => i18n.changeLanguage("de"));

  it("says in German what OpenSCAD means, and where", () => {
    expect(say("ERROR: Parser error: syntax error in line 2")).toBe("Fehler in Zeile 2: Hier stimmt etwas an der Schreibweise nicht. Oft fehlt davor ein Semikolon oder eine Klammer.");
    expect(say('WARNING: Ignoring unknown variable "rod_d" in line 1')).toBe("Warnung in Zeile 1: Die Variable „rod_d“ gibt es nicht.");
    expect(say("WARNING: Ignoring unknown module 'foo' in line 3")).toBe("Warnung in Zeile 3: Das Modul „foo“ gibt es nicht, es wird weggelassen.");
    expect(say("WARNING: Can't open include file 'nix.scad'. in line 1")).toBe("Warnung in Zeile 1: Die Datei „nix.scad“ wurde nicht gefunden.");
    expect(say("ERROR: The model produced no 3D geometry.")).toBe("Fehler: Es ist kein Körper entstanden.");
    expect(say("TRACE: called by 'screw_hole' in line 4")).toBe("Aufgerufen von „screw_hole“ in Zeile 4");
  });

  it("keeps the author's own words of a failed check", () => {
    expect(say("ERROR: Assertion 'false' failed: \"zu klein\" in line 1")).toBe("Fehler in Zeile 1: zu klein");
    expect(say("ERROR: Assertion '(1 > 2)' failed in line 1")).toBe("Fehler in Zeile 1: Die Prüfung „(1 > 2)“ im Code ist nicht erfüllt.");
  });

  it("names the file when the place is not in the part's own code", () => {
    expect(say('WARNING: Ignoring unknown variable "x" in file /libraries/partailor.scad, line 141')).toBe("Warnung in partailor.scad, Zeile 141: Die Variable „x“ gibt es nicht.");
  });

  it("reads the sizes of a piece in mid-air", () => {
    expect(say("ERROR: A separate piece (80.0 × 50.0 × 1.2 mm) floats 28.8 mm above the build plate and would print in mid-air. Connect it to the rest (e.g. a cut goes all the way through a wall) or move it down to z = 0.")).toBe(
      "Fehler: Ein loses Stück (80,0 × 50,0 × 1,2 mm) schwebt 28,8 mm über dem Druckbett. Verbinde es mit dem Rest oder setze es auf z = 0.",
    );
  });

  it("leaves what it does not know as it is", () => {
    expect(say("WARNING: something new in line 7")).toBe("WARNING: something new in line 7");
  });

  it("says it in plain English too", async () => {
    await i18n.changeLanguage("en");
    expect(say('WARNING: Ignoring unknown variable "rod_d" in line 1')).toBe("Warning in line 1: There is no variable “rod_d”.");
    await i18n.changeLanguage("de");
  });
});
