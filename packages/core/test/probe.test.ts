import { describe, expect, it } from "vitest";
import { fitKey, isFitEcho, parseFitEchoes, probeCode, probeTag } from "../src/probe.js";

describe("probe", () => {
  it("parses and dedupes fit echoes", () => {
    const fits = parseFitEchoes([
      '"P2F_FIT|round|24.2|slide|external"',
      '"P2F_FIT|round|24.2|slide|external"',
      '"P2F_FIT|pocket|[60, 22]|press|printed"',
      '"hello"',
      '"P2F_FIT|round|0|slide|external"',
    ]);
    expect(fits).toEqual([
      { kind: "round", size: [24.2], fit: "slide", mate: "external" },
      { kind: "pocket", size: [60, 22], fit: "press", mate: "printed" },
    ]);
    expect(fitKey(fits[1]!)).toBe("pocket|60x22|press|printed");
    expect(probeTag(fits[1]!)).toBe("60x22mm_press");
    expect(isFitEcho('"P2F_FIT|round|3|loose|printed"')).toBe(true);
    expect(isFitEcho('"x"')).toBe(false);
  });
  it("adds a peg for printed round fits only", () => {
    expect(probeCode({ kind: "round", size: [8], fit: "slide", mate: "printed" })).toContain("fit_peg(");
    expect(probeCode({ kind: "round", size: [8], fit: "slide", mate: "external" })).not.toContain("fit_peg(");
  });
});

describe("peg test piece", () => {
  it("parses peg echoes and builds a pin on a plate", () => {
    const [u] = parseFitEchoes(['"P2F_FIT|peg|5|slide|external"']);
    expect(u).toEqual({ kind: "peg", size: [5], fit: "slide", mate: "external" });
    expect(probeCode(u!)).toContain('fit_peg_d(d, "slide", "external")');
  });
});
