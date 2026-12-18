import {
  AVATAR_MAX_BYTES,
  AVATAR_SOURCE_MAX_BYTES,
} from "./webpValidate";

const MAX_EDGE = 512;

/**
 * Convert a user-picked image File to a WebP data URL (client-side).
 * Enforces source size and output byte budget for security/performance.
 */
export async function fileToWebpDataUrl(file: File): Promise<string> {
  if (file.size > AVATAR_SOURCE_MAX_BYTES) {
    throw new Error("IMAGE_TOO_LARGE");
  }
  if (!file.type.startsWith("image/")) {
    throw new Error("NOT_IMAGE");
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("CANVAS");
  }
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  let quality = 0.82;
  let dataUrl = canvas.toDataURL("image/webp", quality);
  while (dataUrl.length * 0.75 > AVATAR_MAX_BYTES && quality > 0.4) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL("image/webp", quality);
  }
  if (dataUrl.length * 0.75 > AVATAR_MAX_BYTES) {
    throw new Error("WEBP_TOO_LARGE");
  }
  if (!dataUrl.startsWith("data:image/webp")) {
    throw new Error("WEBP_UNSUPPORTED");
  }
  return dataUrl;
}
