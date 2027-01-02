import { actorFromSession, isAccessRefused } from "@/data/access";
import { addReceiptFile } from "@/data/access/receipts-add";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { bytesOf, readStaffUpload, uploadJson } from "@/data/http/staff-upload";
import { RECEIPT_FILE_MAX_BYTES, RECEIPT_PRINT_MAX_BYTES, RECEIPT_READABLE_MAX_BYTES, RECEIPT_THUMBNAIL_MAX_BYTES, RECEIPT_TOO_LARGE } from "@/data/receipts/model";

/**
 * One file of a receipt: the untouched original, with the browser's readable copy, print copy and thumbnail when it made them
 * (story 21.2). A route, not a server action, so an upload that waited on the phone can be sent again. Access is
 * checked before the body is read, and `owner` is who took the photo: a waiting photo never goes to anyone else.
 */

const MAX_BODY = RECEIPT_FILE_MAX_BYTES + RECEIPT_READABLE_MAX_BYTES + RECEIPT_PRINT_MAX_BYTES + RECEIPT_THUMBNAIL_MAX_BYTES + 64 * 1024;

export async function POST(request: Request) {
  const read = await readStaffUpload(request, { permission: "receipts.use", maxBytes: MAX_BODY, tooLarge: RECEIPT_TOO_LARGE, notFound: "This receipt was not found." });
  if ("refused" in read) return read.refused;
  const { session, form } = read;
  // Another person is signed in on this phone now: the photo waits for the one who took it.
  if (form.get("owner") !== session.userId) return uploadJson(fail("other_person", "This photo was taken by someone else."), 401);
  const original = await bytesOf(form.get("original"));
  if (!original) return uploadJson(fail("invalid", "Choose a file."), 400);
  try {
    const result = await addReceiptFile(actorFromSession(session), {
      receiptId: String(form.get("receiptId") ?? ""),
      fileId: String(form.get("fileId") ?? ""),
      append: form.get("append") === "1",
      last: form.get("last") === "1",
      original,
      readable: await bytesOf(form.get("readable")),
      print: await bytesOf(form.get("print")),
      thumbnail: await bytesOf(form.get("thumbnail")),
    });
    if (result.ok) return uploadJson(result, 200);
    const status: Record<string, number> = { not_found: 404, deleted: 410, too_large: 413 };
    return uploadJson(result, status[result.error.code] ?? 422);
  } catch (error) {
    if (isAccessRefused(error)) return uploadJson(fail("forbidden", error.message), 403);
    console.error("receipt.upload_failed", errorFields(error));
    return uploadJson(fail("failed", "The upload failed. Try again."), 500);
  }
}
