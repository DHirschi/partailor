import { describe, expect, it } from "vitest";
import { decodeFitCode, defaultProfile, encodeFitCode, FIT_CODE_ALPHABET, type FitProfile } from "../src/index.js";

const calibrated: FitProfile = {
  ...defaultProfile("PETG"),
  printed: { loose: 0.55, slide: 0.32, press: -0.04 },
  external: { loose: 0.48, slide: 0.27, press: 0.06 },
  thread: { loose: 0.6, slide: 0.42, press: 0.12 },
  holeComp: 0.18,
  calibratedAt: { printed: "2026-12-01", external: "2026-12-02" },
};

describe("fit code", () => {
  it("round-trips every value, the material and the calibration state", () => {
    const code = encodeFitCode(calibrated);
    expect(code).toMatch(/^PF1(-[0-9A-HJKMNP-TV-Z]{4}){6}$/);
    expect(decodeFitCode(code)).toEqual({
      material: "PETG",
      printed: calibrated.printed,
      external: calibrated.external,
      thread: calibrated.thread,
      holeComp: 0.18,
      calibrated: true,
    });
  });

  it("uses the printed table for threads until they are calibrated", () => {
    const d = decodeFitCode(encodeFitCode(defaultProfile("PLA")))!;
    expect(d.thread).toEqual(d.printed);
    expect(d.calibrated).toBe(false);
  });

  it("ignores case, dashes and spaces and reads I, L and O kindly", () => {
    const code = encodeFitCode(calibrated);
    const messy = code.toLowerCase().replace(/-/g, " ").replace(/1/g, "l").replace(/0/g, "o");
    expect(decodeFitCode(`  ${messy} `)).toEqual(decodeFitCode(code));
  });

  it("rejects every single wrong digit and every swap of neighbouring digits", () => {
    const plain = encodeFitCode(calibrated).replace(/-/g, "");
    for (let i = 3; i < plain.length; i++) {
      for (const c of FIT_CODE_ALPHABET) {
        if (c === plain[i]) continue;
        expect(decodeFitCode(plain.slice(0, i) + c + plain.slice(i + 1)), `digit ${i} → ${c}`).toBeUndefined();
      }
      if (i + 1 < plain.length && plain[i] !== plain[i + 1]) {
        expect(decodeFitCode(plain.slice(0, i) + plain[i + 1] + plain[i] + plain.slice(i + 2))).toBeUndefined();
      }
    }
  });

  it("rejects other lengths, versions and characters", () => {
    const code = encodeFitCode(calibrated);
    expect(decodeFitCode("")).toBeUndefined();
    expect(decodeFitCode(code.slice(0, -1))).toBeUndefined();
    expect(decodeFitCode(code.replace("PF1", "PF2"))).toBeUndefined();
    expect(decodeFitCode(code.replace(/.$/, "U"))).toBeUndefined();
  });
});
