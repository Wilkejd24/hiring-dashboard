/** Reads a JPEG's size without decoding it. */

/** Width and height of a JPEG and its colour channels, from its frame header. */
export function jpegSize(b: Uint8Array): { width: number; height: number; channels: number } | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    if (marker === 0xff) {
      i++;
      continue;
    }
    const length = (b[i + 2]! << 8) | b[i + 3]!;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      const height = (b[i + 5]! << 8) | b[i + 6]!;
      const width = (b[i + 7]! << 8) | b[i + 8]!;
      const channels = b[i + 9]!;
      return width && height && (channels === 1 || channels === 3) ? { width, height, channels } : null;
    }
    i += 2 + length;
  }
  return null;
}
