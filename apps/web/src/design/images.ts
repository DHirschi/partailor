/** Photos for the design chat, downscaled in the browser so they stay small in requests and saved chats. */

export interface Photo {
  mediaType: "image/jpeg";
  /** Base64 without the data: prefix, as the API wants it. */
  data: string;
  /** Small data URL for the chat bubble. */
  thumb: string;
}

/** Longest side sent to Claude; above this the API scales down anyway. */
const MAX_SIDE = 1280;
const THUMB_SIDE = 160;
export const MAX_PHOTOS = 4;

export async function preparePhoto(file: File): Promise<Photo> {
  const img = await loadImage(file);
  const full = drawScaled(img, MAX_SIDE).toDataURL("image/jpeg", 0.82);
  const thumb = drawScaled(img, THUMB_SIDE).toDataURL("image/jpeg", 0.7);
  return { mediaType: "image/jpeg", data: full.slice(full.indexOf(",") + 1), thumb };
}

export function photoDataUrl(p: Photo): string {
  return `data:${p.mediaType};base64,${p.data}`;
}

async function loadImage(file: File): Promise<CanvasImageSource & { width: number; height: number }> {
  // createImageBitmap respects the photo's EXIF orientation; the <img> fallback covers browsers without it.
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* fall through */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawScaled(img: CanvasImageSource & { width: number; height: number }, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // transparent PNGs become white, not black, as JPEG
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}
