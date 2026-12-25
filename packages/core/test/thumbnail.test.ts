import { unzlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { renderThumbnail } from "../src/design/preview.js";

describe("library picture without a browser", () => {
  it("shows the part on a transparent background", () => {
    // one big triangle facing the camera
    const png = renderThumbnail(new Float32Array([0, 0, 0, 20, 0, 0, 20, 0, 20]), { min: [0, 0, 0], max: [20, 0, 20], size: [20, 0, 20] }, 64);
    const view = new DataView(png.buffer, png.byteOffset);
    expect([view.getUint32(16), view.getUint32(20), png[25]]).toEqual([64, 64, 6]);
    const at = 8 + 25;
    const raw = unzlibSync(png.subarray(at + 8, at + 8 + view.getUint32(at)));
    const alpha = Array.from({ length: 64 * 64 }, (_, i) => raw[Math.floor(i / 64) * 257 + 1 + (i % 64) * 4 + 3]!);
    expect(alpha[0]).toBe(0);
    expect(alpha.filter((a) => a === 255).length).toBeGreaterThan(300);
  });
});
