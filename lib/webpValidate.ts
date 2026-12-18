/** Max stored avatar size after WebP encode (security: upload limit). */
export const AVATAR_MAX_BYTES = 256 * 1024;
/** Max source file before client encode. */
export const AVATAR_SOURCE_MAX_BYTES = 2 * 1024 * 1024;

const WEBP_RIFF = [0x52, 0x49, 0x46, 0x46] as const; // RIFF
const WEBP_WEBP = [0x57, 0x45, 0x42, 0x50] as const; // WEBP at offset 8

/** True when buffer looks like a WebP file (RIFF....WEBP). */
export function isWebpBuffer(buf: Uint8Array): boolean {
  if (buf.length < 12) return false;
  for (let i = 0; i < 4; i++) {
    if (buf[i] !== WEBP_RIFF[i]) return false;
  }
  for (let i = 0; i < 4; i++) {
    if (buf[8 + i] !== WEBP_WEBP[i]) return false;
  }
  return true;
}

export function decodeBase64ToBytes(raw: string): Buffer {
  const cleaned = raw.replace(/^data:image\/webp;base64,/i, "").trim();
  return Buffer.from(cleaned, "base64");
}
