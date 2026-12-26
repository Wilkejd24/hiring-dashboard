import { and, count, eq, isNull, lt, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import * as z from "zod";
import { keptName, mediaTypeOf, isPicture, sniffAttachment, SPOTS, takes, type Spot } from "@/data/communications/attachment-kinds";
import { ATTACHMENT_MAX_BYTES, SMALL_PICTURE_MAX_BYTES, TOO_LARGE, UNSENT_MAX, WRONG_KIND } from "@/data/communications/attachment-model";
import { communicationAttachment } from "@/data/communications/attachment-schema";
import { dropAttachmentsTx } from "@/data/communications/attachments";
import { sniffPictureOrPdf } from "@/data/core/file-kind";
import { errorFields } from "@/data/core/log";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { getDb, type Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { assertOpen, Refusal } from "./communications";
import { assertAccess, recordSystemEvent, RETENTION_JOB_ACTOR, withAccess, type Actor, type UserActor } from "./index";
import { removeStored } from "./remove-stored";

/**
 * Story 22.13: a file picked for a request and not sent yet. It goes up as soon as it is picked, belongs to no request,
 * and only the person who added it can open or drop it. One never sent goes after a day. No name is logged.
 */

const isId = (id: unknown): id is string => z.uuid().safeParse(id).success;
const DAY = 24 * 60 * 60 * 1000;
const TOO_MANY = "You have too many files waiting. Send or remove some first.";

/** Deletes stored files at once. A failure stays queued, and never undoes what was saved. */
export async function deleteAttachmentFiles(keys: string[]) {
  await removeStored(keys, "communication_attachment.file_delete_failed").catch((error) => console.error("communication_attachment.file_delete_failed", errorFields(error)));
}

async function waitingTx(tx: Tx, userId: string) {
  const [row] = await tx.select({ n: count() }).from(communicationAttachment).where(and(eq(communicationAttachment.addedBy, userId), isNull(communicationAttachment.requestId)));
  return row?.n ?? 0;
}

export type Upload = { spot: string; name: string; bytes: Uint8Array; small: Uint8Array | null };

export async function uploadAttachment(actor: Actor | null, upload: Upload): Promise<ActionResult<{ id: string; name: string; mediaType: string; hasSmall: boolean }>> {
  const spot = SPOTS.find((s) => s === upload.spot) as Spot | undefined;
  if (!spot) return fail("invalid_input", "Choose a file.");
  if (upload.bytes.byteLength > ATTACHMENT_MAX_BYTES) return fail("too_large", TOO_LARGE);
  const kind = sniffAttachment(upload.bytes, upload.name);
  if (!kind || !takes(spot, kind)) return fail("wrong_type", WRONG_KIND);
  const mediaType = mediaTypeOf(kind);
  const name = keptName(upload.name, kind);
  // The browser's small picture is taken only when it is what it says, of a picture.
  const small = upload.small && isPicture(mediaType) && upload.small.byteLength <= SMALL_PICTURE_MAX_BYTES && sniffPictureOrPdf(upload.small) === "image/jpeg" ? upload.small : null;

  // Checked before anything is stored.
  const action = "communication_attachment.uploaded";
  const user = await assertAccess(actor, { permission: "communications.view", action, record: { type: "communication_attachment" } });
  assertOpen(user);
  if ((await getDb().transaction((tx) => waitingTx(tx, user.userId))) >= UNSENT_MAX) return fail("too_many", TOO_MANY);

  const id = uuidv7();
  const storageKey = `communications/${crypto.randomUUID()}`;
  const thumbnailKey = small ? `communications/${crypto.randomUUID()}` : null;
  let kept = false;
  try {
    await getFileStore().put(storageKey, upload.bytes, { contentType: mediaType, size: upload.bytes.byteLength });
    if (small && thumbnailKey) await getFileStore().put(thumbnailKey, small, { contentType: "image/jpeg", size: small.byteLength });
    await withAccess(actor, { permission: "communications.view", action, record: { type: "communication_attachment", id }, details: () => ({ spot }) }, async (tx, a: UserActor) => {
      assertOpen(a);
      // Two uploads at once take turns at the count.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`attachment:${a.userId}`}))`);
      if ((await waitingTx(tx, a.userId)) >= UNSENT_MAX) throw new Refusal("too_many", TOO_MANY);
      await tx.insert(communicationAttachment).values({ id, spot, storageKey, thumbnailKey, name, mediaType, sizeBytes: upload.bytes.byteLength, addedBy: a.userId });
      return true;
    });
    kept = true;
    return ok({ id, name, mediaType, hasSmall: thumbnailKey !== null });
  } catch (error) {
    if (error instanceof Refusal) return fail(error.code, error.message);
    throw error;
  } finally {
    if (!kept) await deleteAttachmentFiles([storageKey, ...(thumbnailKey ? [thumbnailKey] : [])]);
  }
}

/** Takes back a file picked and not sent. */
export async function discardUpload(actor: Actor | null, id: string): Promise<void> {
  if (!isId(id)) return;
  const keys = await withAccess<string[] | null>(actor, { permission: "communications.view", action: "communication_attachment.discarded", record: { type: "communication_attachment", id } }, async (tx, a) => {
    assertOpen(a);
    const gone = await dropAttachmentsTx(tx, and(eq(communicationAttachment.id, id), eq(communicationAttachment.addedBy, a.userId), isNull(communicationAttachment.requestId)));
    return gone.length > 0 ? gone : null;
  });
  await deleteAttachmentFiles(keys ?? []);
}

/**
 * The daily run: files picked more than a day ago and never sent. It runs from the first day, unlike the purge of
 * records, whose start date is not this module's to move.
 */
export async function removeUnsentUploads(now: Date = new Date()): Promise<number> {
  const before = new Date(now.getTime() - DAY);
  const keys = await getDb().transaction(async (tx) => {
    const gone = await dropAttachmentsTx(tx, and(isNull(communicationAttachment.requestId), lt(communicationAttachment.createdAt, before)));
    if (gone.length > 0) await recordSystemEvent(tx, RETENTION_JOB_ACTOR, { action: "communication_attachment.unsent_removed", record: { type: "communication_attachment", id: null }, details: { count: gone.length } });
    return gone;
  });
  await deleteAttachmentFiles(keys);
  return keys.length;
}
