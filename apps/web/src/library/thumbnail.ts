/** Square PNG thumbnail of the 3D view, cropped to the centre. */
export function captureThumbnail(canvas: HTMLCanvasElement | undefined, size = 256): string | undefined {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return undefined;
  const side = Math.min(canvas.width, canvas.height);
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const ctx = out.getContext("2d");
  if (!ctx) return undefined;
  ctx.drawImage(canvas, (canvas.width - side) / 2, (canvas.height - side) / 2, side, side, 0, 0, size, size);
  try {
    return out.toDataURL("image/png");
  } catch {
    return undefined;
  }
}
