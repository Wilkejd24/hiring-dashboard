/** Fetching a stored file of one's own receipt. */

import { and, eq } from "drizzle-orm";
import { getFileStore } from "@/data/platform/files";
import { receipt, receiptFile } from "@/data/receipts/schema";
import { type Actor } from "./index";
import { own } from "./receipts-own";
import { isId } from "@/data/core/ids";

export type FileVariant = "original" | "readable" | "thumbnail";

export async function getReceiptFile(actor: Actor | null, fileId: string, variant: FileVariant) {
  if (!isId(fileId)) return null;
  const found = await own(
    actor,
    "receipt_file.viewed",
    null,
    async (tx, a) => {
      const [row] = await tx
        .select({ file: receiptFile })
        .from(receiptFile)
        .innerJoin(receipt, eq(receipt.id, receiptFile.receiptId))
        .where(and(eq(receiptFile.id, fileId), eq(receipt.ownerId, a.userId)));
      return row?.file ?? null;
    },
    () => ({ fileId }),
  );
  if (!found) return null;
  const key = variant === "original" ? found.originalKey : variant === "readable" ? found.readableKey : found.thumbnailKey;
  if (!key) return null;
  const stored = await getFileStore().get(key);
  return stored ? { stored, mediaType: variant === "original" ? found.mediaType : "image/jpeg" } : null;
}
