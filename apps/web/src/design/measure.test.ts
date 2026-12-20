import { describe, expect, it } from "vitest";
import { CARD_MM, measuredMm, mmPerPixel, toImage, uncertaintyMm } from "./measure";

describe("photo measuring", () => {
  it("scales lengths by the reference", () => {
    const s = mmPerPixel({ x: 100, y: 100 }, { x: 100 + 428, y: 100 }, CARD_MM)!;
    expect(s).toBeCloseTo(0.2, 9);
    expect(measuredMm({ x: 0, y: 0 }, { x: 300, y: 400 }, s)).toBe(100);
  });

  it("needs a reference of some length", () => {
    expect(mmPerPixel({ x: 0, y: 0 }, { x: 5, y: 0 }, CARD_MM)).toBeUndefined();
    expect(mmPerPixel({ x: 0, y: 0 }, { x: 50, y: 0 }, 0)).toBeUndefined();
  });

  it("estimates how exact a length is", () => {
    // 428 px reference, 200 px line at 0.2 mm/px: about 40 mm ± 0.6 mm
    expect(uncertaintyMm(428, 200, 0.2)).toBe(0.6);
  });

  it("maps a tap on a letterboxed image to image pixels", () => {
    const box = { left: 10, top: 20, width: 400, height: 400 } as DOMRect;
    // 800 × 400 image shown at 400 × 200, centred vertically (100 px bars)
    expect(toImage(210, 220, box, { w: 800, h: 400 })).toEqual({ x: 400, y: 200 });
    expect(toImage(0, 0, box, { w: 800, h: 400 })).toEqual({ x: 0, y: 0 });
  });
});
