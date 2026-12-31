import type { Spot } from "./attachment-kinds";

/** Story 22.13: the limits and words of attachments, and what counts as a link. No server imports: the browser uses it. */

export const PER_SPOT = 10;
export const ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const SMALL_PICTURE_MAX_BYTES = 200 * 1024;
export const ATTACHMENT_NOTE_MAX = 200;
export const LINK_MAX = 500;
/** Files one person may have picked and not sent, so the store cannot be filled. */
export const UNSENT_MAX = 40;

export const TOO_LARGE = "Larger than the 25 MB limit.";
export const WRONG_KIND = "We can't use this kind of file. Try a PDF or a picture.";
export const BAD_LINK = "Paste the whole link, starting with https://";
export const SPOT_FULL = `Up to ${PER_SPOT} here, links counted.`;
export const FILE_GONE = "This file isn't here any more. Remove it and add it again.";

export const SPOT_NAMES: Record<Spot, string> = { inspiration: "Inspiration", extra: "Additional attachments", print: "The file to print" };

/** A link as it is kept, or null when it is not one: `http` or `https`, no spaces; a bare address gets `https://`. */
export function cleanLink(value: unknown): string | null {
  let link = typeof value === "string" ? value.trim() : "";
  if (!link || /\s/.test(link)) return null;
  // "example.org:8080/x" is an address with a port, not a scheme.
  if (!/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(link)) link = `https://${link}`;
  if (link.length > LINK_MAX || !/^https?:\/\/[^/]/i.test(link)) return null;
  try {
    return /[^.]\.[^.]/.test(new URL(link).hostname) ? link : null;
  } catch {
    return null;
  }
}

/** A link as it is shown. Only the layout shortens it. */
export const shownLink = (link: string) => link.replace(/^https:\/\//i, "");

/** One thing the form sends: a picked file or one already there by its id, or a new link. */
export type AttachmentInput = { id?: string; spot: Spot; link?: string; note: string };

/** What the request form sends: what is in the two spots, and what was taken out. A form from before the release sends none. */
export type AttachmentsInput = { items: AttachmentInput[]; removed: string[] };

/** One attachment as a page shows it. */
export type ShownAttachment = {
  id: string;
  spot: Spot;
  /** The file's name, or the address. */
  name: string;
  link: string | null;
  note: string;
  mediaType: string | null;
  hasSmall: boolean;
  /** "Added by you January 12", for what came after the day the request was sent. */
  added: string;
  canRemove: boolean;
};
