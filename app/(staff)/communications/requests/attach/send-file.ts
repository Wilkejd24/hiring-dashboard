import { decode, drawn } from "@/components/files/picture";
import type { Spot } from "@/data/communications/attachment-kinds";
import { ATTACHMENT_MAX_BYTES, SMALL_PICTURE_MAX_BYTES, TOO_LARGE, WRONG_KIND } from "@/data/communications/attachment-model";
import { kindFor } from "./drafts";

/** Story 22.13: puts one picked file up, with a small picture of it when the browser can draw one. */

const SMALL_LONG_EDGE = 320;
const FAILED = "It didn’t go up. Check your connection and try again.";

export type Sent = { ok: true; id: string; name: string; mediaType: string; hasSmall: boolean } | { ok: false; problem: string; again: boolean };

async function smallPictureOf(file: File): Promise<Blob | null> {
  try {
    const { source, width, height, done } = await decode(file);
    try {
      const made = width && height ? await drawn(source, width, height, Math.min(1, SMALL_LONG_EDGE / Math.max(width, height)))?.(0.7) : null;
      return made && made.size <= SMALL_PICTURE_MAX_BYTES ? made : null;
    } finally {
      done();
    }
  } catch {
    return null; // An icon stands in.
  }
}

export async function sendFile(spot: Spot, file: File): Promise<Sent> {
  if (file.size > ATTACHMENT_MAX_BYTES) return { ok: false, problem: TOO_LARGE, again: false };
  try {
    const kind = await kindFor(spot, file);
    if (!kind) return { ok: false, problem: WRONG_KIND, again: false };
    const form = new FormData();
    form.set("spot", spot);
    form.set("file", file, file.name);
    const small = kind.picture ? await smallPictureOf(file) : null;
    if (small) form.set("small", small, "small.jpg");
    const response = await fetch("/communications/requests/upload", { method: "POST", body: form });
    const result = await response.json();
    if (result.ok) return { ok: true, ...result.data };
    // Too large or the wrong kind will be so again; anything else may work a second time.
    return { ok: false, problem: result.error?.message ?? FAILED, again: response.status !== 413 && result.error?.code !== "wrong_type" };
  } catch {
    return { ok: false, problem: FAILED, again: true };
  }
}
