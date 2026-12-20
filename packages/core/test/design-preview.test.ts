import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32, encodePng, renderPreview, toBase64 } from "../src/design/index.js";

describe("portable preview encoding", () => {
  it("computes the same CRC-32 as zlib", () => {
    const bytes = new TextEncoder().encode("IHDR partailor preview");
    expect(crc32(bytes)).toBe(zlib.crc32(bytes) >>> 0);
  });

  it("writes a PNG whose pixel data inflates back to the image", () => {
    const rgb = new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 9, 9, 9]);
    const png = encodePng(rgb, 2, 2);
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset);
    expect(view.getUint32(16)).toBe(2); // width
    const idatLen = view.getUint32(33);
    const idat = png.subarray(41, 41 + idatLen);
    expect([...zlib.inflateSync(idat)]).toEqual([0, 255, 0, 0, 0, 255, 0, 0, 0, 0, 255, 9, 9, 9]);
  });

  it("renders a cube preview", () => {
    // two triangles are enough to exercise the rasterizer
    const positions = new Float32Array([0, 0, 0, 10, 0, 0, 0, 10, 0, 0, 0, 0, 0, 0, 10, 10, 0, 10]);
    const png = renderPreview(positions, { min: [0, 0, 0], max: [10, 10, 10], size: [10, 10, 10] } as never, 32);
    expect(png.length).toBeGreaterThan(100);
  });

  it("encodes base64 like Buffer", () => {
    const bytes = new Uint8Array(70000).map((_, i) => i * 7);
    expect(toBase64(bytes)).toBe(Buffer.from(bytes).toString("base64"));
  });
});
