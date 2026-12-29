import { describe, expect, it } from "vitest";
import { fixed, screwSize, signedMm } from "./num";

describe("number formatting", () => {
  it("uses the language's decimal separator without grouping", () => {
    expect(fixed(1234.5, 2, "de")).toBe("1234,50");
    expect(fixed(1234.5, 2, "en")).toBe("1234.50");
  });
  it("signs clearances", () => {
    expect(signedMm(0.25, "de")).toBe("+0,25");
    expect(signedMm(-0.1, "en")).toBe("-0.10");
    expect(signedMm(0, "de")).toBe("0,00");
  });
  it("writes screw sizes with the language's decimal sign", () => {
    expect(screwSize("M2.5", "de")).toBe("M2,5");
    expect(screwSize("M2.5", "en")).toBe("M2.5");
    expect(screwSize("M3", "de")).toBe("M3");
    expect(screwSize("Version 2.5", "de")).toBe("Version 2.5"); // other texts stay as they are
  });
});
