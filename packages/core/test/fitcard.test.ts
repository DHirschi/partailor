import { describe, expect, it } from "vitest";
import { defaultProfile, fitCard, withHistory, type FitProfile } from "../src/index.js";

const measured: FitProfile = {
  ...defaultProfile("PETG"),
  printed: { loose: 0.55, slide: 0.32, press: -0.04 },
  external: { loose: 0.48, slide: 0.27, press: 0.06 },
  holeComp: 0.18,
  calibratedAt: { printed: "2026-12-01", external: "2026-12-02" },
};

describe("fit card", () => {
  it("names the printer, nozzle and material and every clearance", () => {
    const card = fitCard(measured);
    expect(card).toContain("Printer: Bambu Lab P2S, 0.4 mm nozzle, PETG\n");
    expect(card).toContain("- Printed part in printed part: loose 0.55, slide 0.32, press -0.04 (measured)");
    expect(card).toContain("- Printed part with a real object (rod, bearing, magnet): loose 0.48, slide 0.27, press 0.06 (measured)");
    expect(card).toContain("- Printed thread in printed thread: loose 0.55, slide 0.32, press -0.04 (not measured, taken from printed parts)");
  });

  it("says what a clearance is measured on, with worked sizes that match the library", () => {
    const card = fitCard(measured);
    expect(card).toMatch(/TOTAL difference.*diameter.*Not per side/);
    expect(card).toContain("8 mm rod that slides = 8.27 mm hole");
    expect(card).toContain("8 mm hole, pin that slides = 7.73 mm");
    expect(card).toContain("8.00 mm pin that slides = 8.32 mm hole");
    expect(card).toContain("Only holes without a fit from this card get 0.18 mm more");
    expect(card).toContain("the inside of a box or container is not such a hole");
  });

  it("does not pass starting values off as measured", () => {
    const card = fitCard(defaultProfile("PLA"));
    expect(card.match(/starting value, not measured/g)).toHaveLength(2);
    expect(card).not.toMatch(/\(measured\)/);
    expect(card).toContain("Not all of these values are measured");
    expect(fitCard(measured)).not.toContain("Not all of these values");
  });

  it("tells values that learned from prints", () => {
    const learned = withHistory({ ...measured, external: { ...measured.external, slide: 0.32 } }, measured, "feedback");
    expect(fitCard(learned)).toContain("slide 0.32, press 0.06 (adjusted from rated prints)");
  });

  it("lists tested screw holes as sizes to model, own materials and other nozzles", () => {
    const card = fitCard({ ...measured, ownMaterial: "PETG-CF", nozzle: 0.6, holes: { insert: { M3: 0.1 }, tap: { "wood3.5": 0.2 } } });
    expect(card).toContain("- M3, heat-set insert: model 4.10 mm");
    expect(card).toContain("- wood screw 3.5, screw cuts its own thread: model 2.83 mm");
    expect(card).toContain("0.6 mm nozzle, PETG-CF (behaves like PETG)");
    expect(card).toContain("walls at least 1.2 mm");
    expect(fitCard(measured)).not.toContain("Tested screw holes");
  });

  it("never writes a negative zero", () => {
    expect(fitCard({ ...measured, external: { ...measured.external, press: -0.001 } })).toContain("press 0.00");
  });
});
