/** The files of the move: which copies are still needed, storing each one and checking what was stored. */

import { createHash } from "node:crypto";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { type ActionResult } from "@/data/core/result";
import { storageDeletion } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { sniffPictureOrPdf } from "@/data/core/file-kind";
import { RECEIPT_FILE_MAX_BYTES } from "@/data/receipts/model";
import { moveId } from "@/data/receipts/move/mapping";
import { MOVE_ACTIONS, planPerson, storedCopies } from "@/data/receipts/move/plan";
import { FILE_VARIANTS, MOVE_READABLE_MAX_BYTES, MOVE_THUMBNAIL_MAX_BYTES, VERIFY_AT_ONCE, type FileVariant } from "@/data/receipts/move/wire";
import { receiptFile } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { attempt, personRequest, recorded, Refusal, UNREADABLE } from "./receipts-move-request";

export type NeededCopy = { fileId: string; slot: FileVariant; source: FileVariant };

/** The copies still to send for one person, those already stored and checked left out. */
export async function planMoveFiles(actor: Actor | null, raw: unknown): Promise<ActionResult<{ needed: NeededCopy[] }>> {
  return attempt(actor, "receipt_move.planned", async () => {
    const { userId, shared, person } = await personRequest(raw);
    return recorded(actor, "receipt_move.planned", { type: "receipt_person", id: userId }, async (tx) => {
      const plan = await planPerson(tx, userId, shared, person);
      const stored = await storedCopies(tx, plan.files.map((f) => f.oldId));
      return { needed: plan.uploads.filter((u) => !stored.has(`${u.fileId}\n${u.slot}`)) };
    });
  });
}

const sha256Of = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

const MAX_BYTES: Record<FileVariant, number> = { original: RECEIPT_FILE_MAX_BYTES, readable: MOVE_READABLE_MAX_BYTES, thumbnail: MOVE_THUMBNAIL_MAX_BYTES };

/** A stored file's size and sha256, read a piece at a time: a Worker has little memory. */
async function digest(body: ReadableStream<Uint8Array>) {
  const hash = createHash("sha256");
  let size = 0;
  const reader = body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    hash.update(part.value);
    size += part.value.byteLength;
  }
  return { size, sha256: hash.digest("hex") };
}

/** The same bytes of the same old file always land under the same key, so a run that stopped carries on. */
function keyFor(oldFileId: string, slot: FileVariant, sha256: string) {
  return moveId("stored", `${oldFileId}:${slot}:${sha256}`);
}

/**
 * Stores one copy of one file, untouched, and reads it back to check its sha256. A file that is not the kind it should
 * be is not stored; that is recorded, so the move leaves it out and says so.
 */
export async function storeMoveFile(actor: Actor | null, input: { fileId: string; slot: string; bytes: Uint8Array }): Promise<ActionResult<{ stored: boolean }>> {
  return attempt(actor, MOVE_ACTIONS.fileStored, async () => {
    const { fileId, bytes } = input;
    const slot = FILE_VARIANTS.find((v) => v === input.slot);
    if (!slot || !fileId || fileId.length > 100) throw new Refusal("invalid_input", UNREADABLE);
    if (!bytes.byteLength || bytes.byteLength > MAX_BYTES[slot]) throw new Refusal("too_large", "A file is larger than the limit.");
    const type = sniffPictureOrPdf(bytes);
    const usable = slot === "original" ? type !== null : type === "image/jpeg";
    const sha256 = sha256Of(bytes);
    const id = keyFor(fileId, slot, sha256);
    const key = `receipts/${id}`;
    if (usable) {
      const [held] = await getDb()
        .select({ id: receiptFile.id })
        .from(receiptFile)
        .where(sql`${key} in (${receiptFile.originalKey}, ${receiptFile.readableKey}, ${receiptFile.thumbnailKey})`)
        .limit(1);
      // A file a receipt already holds is never written again.
      if (!held) {
        await getDb().delete(storageDeletion).where(eq(storageDeletion.storageKey, key));
        await getFileStore().put(key, bytes, { contentType: type!, size: bytes.byteLength });
      }
      const back = await getFileStore().get(key);
      if (!back || (await digest(back.body)).sha256 !== sha256) throw new Refusal("not_stored", "A file didn't store correctly. Try the move again.");
    }
    await recorded(actor, MOVE_ACTIONS.fileStored, { type: "receipt_move_file", id }, async () => true, () => ({ oldFileId: fileId, slot, sha256, size: bytes.byteLength, type: type ?? "unknown", usable }));
    return { stored: usable };
  });
}

/** Opens moved files from storage: the original's sha256 and size, and that the copies beside it are there. */
export async function verifyMovedFiles(actor: Actor | null, ids: unknown): Promise<ActionResult<{ checked: number; bad: number }>> {
  return attempt(actor, "receipt_move.files_verified", async () => {
    if (!Array.isArray(ids) || ids.length > VERIFY_AT_ONCE || !ids.every((i) => typeof i === "string" && /^[0-9a-f-]{36}$/.test(i))) throw new Refusal("invalid_input", UNREADABLE);
    const rows = await recorded(actor, "receipt_move.files_verified", { type: "receipt_move" }, async (tx) =>
      ids.length ? tx.select().from(receiptFile).where(and(inArray(receiptFile.id, ids as string[]), isNotNull(receiptFile.oldId))) : [],
      (r) => ({ count: r.length }),
    );
    let bad = 0;
    for (const f of rows) {
      let good = true;
      const original = await getFileStore().get(f.originalKey);
      const found = original ? await digest(original.body) : null;
      if (!found || found.size !== f.sizeBytes || found.sha256 !== f.sha256) good = false;
      for (const key of [f.readableKey, f.thumbnailKey]) {
        if (!key) continue;
        const copy = await getFileStore().get(key);
        if (!copy) good = false;
        else await copy.body.cancel();
      }
      if (!good) bad++;
    }
    return { checked: rows.length, bad };
  });
}
