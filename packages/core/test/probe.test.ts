import { describe, expect, it } from "vitest";
import { fitKey, hasProbe, isFitEcho, parseFitEchoes, probeCode, probeTag } from "../src/probe.js";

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

describe("gaps without a size", () => {
  const gap = (fit: string, mate: string) => `"P2F_FIT|gap|[]|${fit}|${mate}"`;
  it("lists a gap between printed parts, to a real object and in a thread", () => {
    expect(parseFitEchoes([gap("press", "printed"), gap("press", "printed"), gap("slide", "external"), gap("slide", "thread")])).toEqual([
      { kind: "gap", size: [], fit: "press", mate: "printed" },
      { kind: "gap", size: [], fit: "slide", mate: "external" },
      { kind: "gap", size: [], fit: "slide", mate: "thread" },
    ]);
    expect(isFitEcho(gap("slide", "thread"))).toBe(true);
  });
  it("leaves out a gap whose clearance a hole or pocket already shows", () => {
    const fits = parseFitEchoes([gap("slide", "external"), '"P2F_FIT|round|6|slide|external"', gap("loose", "external")]);
    expect(fits.map((f) => `${f.kind} ${f.fit}`)).toEqual(["round slide", "gap loose"]);
  });
  it("has a test piece where a small one tells something", () => {
    const u = { kind: "gap" as const, size: [], fit: "slide" as const };
    expect(hasProbe({ ...u, mate: "printed" })).toBe(true);
    expect(hasProbe({ ...u, mate: "thread" })).toBe(true);
    // E.g. a divider across a whole drawer.
    expect(hasProbe({ ...u, mate: "external" })).toBe(false);
    expect(probeTag({ ...u, mate: "printed" })).toBe("slide");
    expect(probeCode({ ...u, fit: "loose", mate: "printed" })).toContain('p2f_side("loose", "printed")');
    expect(probeCode({ ...u, fit: "loose", mate: "thread" })).toContain('p2f_thread_gap("loose")');
  });
});
