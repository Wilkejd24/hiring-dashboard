/** What a receipt's file in the backup becomes, and which of its copies fills which place. */

import { RECEIPT_FILE_MAX_BYTES, type ReceiptFileKind } from "../model";
import { MOVE_READABLE_MAX_BYTES, MOVE_THUMBNAIL_MAX_BYTES, type FileVariant, type OldFile } from "./wire";
import { time } from "./map-values";

/** Which copy in the backup fills which place in the portal. */
export type Slots = Partial<Record<FileVariant, FileVariant>>;
export type MovedFile = { oldId: string; position: number; kind: ReceiptFileKind; pages: number | null; createdAt: Date | null; slots: Slots | null; problems: string[] };

export function mapFile(f: OldFile, receiptLabel: string): MovedFile {
  const problems: string[] = [];
  const say = (what: string) => problems.push(`${receiptLabel}: ${what}`);
  let kind: ReceiptFileKind = f.kind === "pdf" ? "pdf" : "image";
  const fits = (size: number | null, max: number): size is number => size !== null && size > 0 && size <= max;
  const base = { oldId: f.id, position: f.position, pages: f.pages !== null && Number.isInteger(f.pages) && f.pages > 0 && f.pages < 100_000 ? f.pages : null, createdAt: time(f.createdAt) };

  let original: FileVariant = "original";
  if (!fits(f.has.original, RECEIPT_FILE_MAX_BYTES)) {
    if (f.has.original !== null && f.has.original > RECEIPT_FILE_MAX_BYTES) {
      say("a file is larger than the 25 MB limit, so it does not move. The receipt still does.");
      return { ...base, kind, slots: null, problems };
    }
    if (!fits(f.has.readable, MOVE_READABLE_MAX_BYTES)) {
      say("a file is missing from the backup. The receipt moves without it.");
      return { ...base, kind, slots: null, problems };
    }
    say(kind === "pdf" ? "the PDF is missing from the backup. The picture of its first page moves in its place." : "the original photo is missing from the backup. The readable copy moves in its place.");
    original = "readable";
    kind = "image";
  }

  const slots: Slots = { original };
  // A PDF's "readable copy" is a picture of its pages; the portal draws the PDF itself.
  if (kind === "image" && fits(f.has.readable, MOVE_READABLE_MAX_BYTES)) slots.readable = "readable";
  if (fits(f.has.thumbnail, MOVE_THUMBNAIL_MAX_BYTES)) slots.thumbnail = "thumbnail";
  return { ...base, kind, slots, problems };
}
