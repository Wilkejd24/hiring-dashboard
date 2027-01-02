/** Taking in a file of a receipt: what is accepted, what is stored and the rows made for it. */

import { and, eq, ne } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { auditEvent } from "@/data/core/schema";
import { can } from "@/data/identity/permissions";
import { getAiReceiptService } from "@/data/platform/ai-receipt-reading";
import { getDb, type Db, type Tx } from "@/data/platform/db";
import { getFileStore } from "@/data/platform/files";
import { sniffPictureOrPdf, type PictureOrPdfType } from "@/data/core/file-kind";
import {
  printKeyOf,
  RECEIPT_FULL,
  RECEIPT_FILE_MAX_BYTES,
  RECEIPT_MAX_FILES,
  RECEIPT_PRINT_MAX_BYTES,
  RECEIPT_READABLE_MAX_BYTES,
  RECEIPT_THUMBNAIL_MAX_BYTES,
  RECEIPT_TOO_LARGE,
  RECEIPT_WRONG_TYPE,
} from "@/data/receipts/model";
import { receipt, receiptFile } from "@/data/receipts/schema";
import { assertAccess, type Actor } from "./index";
import { removeStored } from "./remove-stored";
import { FILE_DELETE_FAILED, own, ownReceiptTx } from "./receipts-own";
import { isId } from "@/data/core/ids";

export type AddReceiptFile = {
  receiptId: string;
  fileId: string;
  /** A page added to a receipt that must already exist. */
  append: boolean;
  /** The last file of this upload: the receipt is ready to be read. */
  last: boolean;
  original: Uint8Array;
  readable: Uint8Array | null;
  /** The readable copy saved smaller, for the PDF (story 21.12). */
  print?: Uint8Array | null;
  thumbnail: Uint8Array | null;
};

export type AddedReceiptFile = { receiptId: string; duplicate: boolean; read: boolean };

async function pdfPages(bytes: Uint8Array): Promise<number | null> {
  try {
    return (await PDFDocument.load(bytes, { updateMetadata: false })).getPageCount();
  } catch {
    return null; // Kept all the same; only the page count is unknown.
  }
}

/** The log outlives the receipt, so it says whether this id was one that was deleted. */
async function wasDeleted(db: Db | Tx, receiptId: string): Promise<boolean> {
  const [event] = await db
    .select({ id: auditEvent.id })
    .from(auditEvent)
    .where(and(eq(auditEvent.action, "receipt.deleted"), eq(auditEvent.outcome, "allowed"), eq(auditEvent.recordId, receiptId)))
    .limit(1);
  return !!event;
}

export async function addReceiptFile(actor: Actor | null, input: AddReceiptFile): Promise<ActionResult<AddedReceiptFile>> {
  const { receiptId, fileId, original } = input;
  const gone = () => fail<AddedReceiptFile>("not_found", "This receipt was not found.");
  // A photo that waited on the phone must not bring its receipt back: the phone drops it.
  const deleted = () => fail<AddedReceiptFile>("deleted", "This receipt was deleted.");
  if (!isId(receiptId) || !isId(fileId)) return gone();
  if (original.byteLength > RECEIPT_FILE_MAX_BYTES) return fail("too_large", RECEIPT_TOO_LARGE);
  const mediaType: PictureOrPdfType | null = sniffPictureOrPdf(original);
  if (!mediaType) return fail("wrong_type", RECEIPT_WRONG_TYPE);
  const isPdf = mediaType === "application/pdf";
  // The browser's copies are taken only when they are what they say: small JPEGs, of a picture.
  const copy = (bytes: Uint8Array | null, max: number) => (!isPdf && bytes && bytes.byteLength <= max && sniffPictureOrPdf(bytes) === "image/jpeg" ? bytes : null);
  const readable = copy(input.readable, RECEIPT_READABLE_MAX_BYTES);
  const thumbnail = copy(input.thumbnail, RECEIPT_THUMBNAIL_MAX_BYTES);
  // Kept only beside a readable copy, and only when it saves something.
  const smaller = copy(input.print ?? null, RECEIPT_PRINT_MAX_BYTES);
  const print = readable && smaller && smaller.byteLength < readable.byteLength ? smaller : null;
  const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", new Uint8Array(original))).toString("hex");
  const pages = isPdf ? await pdfPages(original) : null;

  // Checked before anything is stored, so a closed module or another person's receipt stores nothing.
  const user = await assertAccess(actor, { permission: "receipts.use", action: "receipt.file_added", record: { type: "receipt", id: receiptId } });
  if (!can(user, "receipts.use")) return gone();
  const [there] = await getDb().select({ ownerId: receipt.ownerId }).from(receipt).where(eq(receipt.id, receiptId));
  if (there ? there.ownerId !== user.userId : input.append) return gone();
  if (!there && (await wasDeleted(getDb(), receiptId))) return deleted();

  const key = () => `receipts/${crypto.randomUUID()}`;
  const stored: { key: string; bytes: Uint8Array; contentType: string }[] = [{ key: key(), bytes: original, contentType: mediaType }];
  const keep = (bytes: Uint8Array | null) => {
    if (!bytes) return null;
    const k = key();
    stored.push({ key: k, bytes, contentType: "image/jpeg" });
    return k;
  };
  const originalKey = stored[0]!.key;
  const readableKey = keep(readable);
  const thumbnailKey = keep(thumbnail);
  if (print) stored.push({ key: printKeyOf(readableKey!), bytes: print, contentType: "image/jpeg" });
  let used = false;
  try {
    for (const s of stored) await getFileStore().put(s.key, s.bytes, { contentType: s.contentType, size: s.bytes.byteLength });
    const result = await own<ActionResult<AddedReceiptFile> & { added?: boolean }>(
      actor,
      "receipt.file_added",
      receiptId,
      async (tx, a) => {
        if (!input.append) {
          const made = await tx.insert(receipt).values({ id: receiptId, ownerId: a.userId, paidBy: "church_card" }).onConflictDoNothing().returning({ id: receipt.id });
          // Asked after the insert, which waits for a deletion still under way.
          if (made.length && (await wasDeleted(tx, receiptId))) {
            await tx.delete(receipt).where(eq(receipt.id, receiptId));
            return deleted();
          }
        }
        const row = await ownReceiptTx(tx, a, receiptId, true);
        if (!row) return null;
        const files = await tx.select({ id: receiptFile.id, position: receiptFile.position }).from(receiptFile).where(eq(receiptFile.receiptId, receiptId));
        const already = files.some((f) => f.id === fileId); // A retry of an upload that got through.
        if (!already) {
          if (row.state !== "to_hand_in") return fail("handed_in", "This receipt has been handed in, so it cannot change.");
          if (files.length >= RECEIPT_MAX_FILES) return fail("too_many", RECEIPT_FULL);
          await tx.insert(receiptFile).values({
            id: fileId,
            receiptId,
            position: files.reduce((max, f) => Math.max(max, f.position + 1), 0),
            kind: isPdf ? "pdf" : "image",
            originalKey,
            readableKey,
            thumbnailKey,
            mediaType,
            sizeBytes: original.byteLength,
            pages,
            sha256,
          });
        }
        const read = input.last && row.draft && getAiReceiptService() !== null;
        await tx
          .update(receipt)
          .set({ readingState: read ? "pending" : row.draft ? "skipped" : row.readingState, updatedAt: new Date() })
          .where(eq(receipt.id, receiptId));
        const [same] = await tx
          .select({ id: receipt.id })
          .from(receiptFile)
          .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
          .where(and(eq(receipt.ownerId, a.userId), ne(receipt.id, receiptId), eq(receiptFile.sha256, sha256)))
          .limit(1);
        return { ...ok({ receiptId, duplicate: !!same, read }), added: !already };
      },
      () => ({ fileId }),
    );
    if (!result) return gone();
    used = result.ok && result.added === true;
    return result.ok ? ok(result.data) : result;
  } finally {
    if (!used) await removeStored(stored.map((s) => s.key), FILE_DELETE_FAILED);
  }
}
