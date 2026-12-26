/** Whether a file is a photo or a PDF, from its first bytes, never from its name. No imports, so the browser uses it too. */

export type PictureOrPdfType = "image/jpeg" | "image/png" | "image/heic" | "application/pdf";

const ascii = (bytes: Uint8Array, from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

export function sniffPictureOrPdf(bytes: Uint8Array): PictureOrPdfType | null {
  if (bytes.length < 12) return null;
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && ascii(bytes, 1, 4) === "PNG") return "image/png";
  // HEIC and HEIF: an "ftyp" box whose brand says so.
  if (ascii(bytes, 4, 8) === "ftyp" && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(ascii(bytes, 8, 12))) return "image/heic";
  return null;
}
