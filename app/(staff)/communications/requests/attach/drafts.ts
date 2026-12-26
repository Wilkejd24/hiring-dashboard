import { SNIFF_BYTES, isPicture, mediaTypeOf, sniffAttachment, takes, type Spot } from "@/data/communications/attachment-kinds";
import { shownLink, type AttachmentInput, type ShownAttachment } from "@/data/communications/attachment-model";

/** Story 22.13: one thing in a spot while a person is still putting it together. */
export type Draft = {
  key: string;
  spot: Spot;
  /** A stored file's id, or that of one already on the request. A new link has none until it is sent. */
  id?: string;
  link?: string;
  name: string;
  note: string;
  mediaType: string | null;
  hasSmall: boolean;
  /** Already on the request when the form opened. */
  there: boolean;
  /** Already there and added by someone else: not theirs to take out. */
  keep?: boolean;
  state: "ready" | "sending" | "failed";
  problem?: string;
  /** Kept while it can be tried again. */
  file?: File;
};

export const fromShown = (a: ShownAttachment): Draft => ({ key: a.id, spot: a.spot, id: a.id, link: a.link ?? undefined, name: a.name, note: a.note, mediaType: a.mediaType, hasSmall: a.hasSmall, there: true, keep: !a.canRemove, state: "ready" });

export const linkDraft = (spot: Spot, link: string): Draft => ({ key: crypto.randomUUID(), spot, link, name: shownLink(link), note: "", mediaType: null, hasSmall: false, there: false, state: "ready" });

export const fileDraft = (spot: Spot, file: File): Draft => ({ key: crypto.randomUUID(), spot, name: file.name, note: "", mediaType: null, hasSmall: false, there: false, state: "sending", file });

export const inputOf = (d: Draft): AttachmentInput => (d.id ? { id: d.id, spot: d.spot, note: d.note } : { spot: d.spot, link: d.link, note: d.note });

/** What the bytes say it is, when this spot takes it: the server decides again. */
export async function kindFor(spot: Spot, file: File) {
  const kind = sniffAttachment(new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer()), file.name);
  return kind && takes(spot, kind) ? { mediaType: mediaTypeOf(kind), picture: isPicture(mediaTypeOf(kind)) } : null;
}
