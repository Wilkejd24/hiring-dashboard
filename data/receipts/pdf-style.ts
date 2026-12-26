/** The page size, colors and text handling the receipt and mileage PDFs share. */

import { PDFDocument, rgb, type PDFFont } from "pdf-lib";
import { churchDate } from "../core/church-date";

export const PAGE_W = 612;
export const PAGE_H = 792;
export const MARGIN = 36;
export const RIGHT = PAGE_W - MARGIN;
export const WIDTH = PAGE_W - 2 * MARGIN;
export const FOOT = MARGIN + 24;
export const INK = rgb(0.19, 0.18, 0.18);
export const MUTED = rgb(0.42, 0.4, 0.38);
export const RULE = rgb(0.86, 0.84, 0.81);
export const FILL = rgb(0.96, 0.95, 0.93);

export const day = (iso: string | null) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : "-");

/** Replaces what the built-in font cannot draw. */
export function safeText(font: PDFFont) {
  const map: Record<string, string> = { "→": "to", "‘": "'", "’": "'", "“": '"', "”": '"', "–": "-", "—": "-", "…": "...", "•": "-" };
  const known = new Map<string, boolean>();
  const supported = (ch: string) => {
    let v = known.get(ch);
    if (v === undefined) {
      try {
        font.encodeText(ch);
        v = true;
      } catch {
        v = false;
      }
      known.set(ch, v);
    }
    return v;
  };
  return (s: string) =>
    Array.from(s.replace(/\s+/g, " ").replace(/[→‘’“”–—…•]/g, (c) => map[c]!))
      .map((ch) => (supported(ch) ? ch : "?"))
      .join("");
}

export function fit(text: string, font: PDFFont, size: number, max: number): string {
  if (font.widthOfTextAtSize(text, size) <= max) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > max) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

/** The file's own dates, to the day: the same things printed twice in a day are the same bytes, so an email tried again is the same email. */
export function sameDay(doc: PDFDocument, at: Date) {
  const date = new Date(`${churchDate(at)}T12:00:00Z`);
  doc.setCreationDate(date);
  doc.setModificationDate(date);
}
