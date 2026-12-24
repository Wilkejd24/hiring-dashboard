import { actorFromSession, isAccessRefused } from "@/src/access";
import { addReceiptFile } from "@/src/access/receipts-add";
import { getReceiptsOpenTo } from "@/src/access/receipts-setup";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { isSameOrigin } from "@/src/http/same-origin";
import { receiptsOpenFor } from "@/src/identity/permissions";
import { staffSessionFrom } from "@/src/identity/session";
import { RECEIPT_FILE_MAX_BYTES, RECEIPT_PRINT_MAX_BYTES, RECEIPT_READABLE_MAX_BYTES, RECEIPT_THUMBNAIL_MAX_BYTES, RECEIPT_TOO_LARGE } from "@/src/receipts/model";

/**
 * One file of a receipt: the untouched original, with the browser's readable copy, print copy and thumbnail when it made them
 * (story 21.2). A route, not a server action, so an upload that waited on the phone can be sent again. Access is
 * checked before the body is read, and `owner` is who took the photo: a waiting photo never goes to anyone else.
 */

const MAX_BODY = RECEIPT_FILE_MAX_BYTES + RECEIPT_READABLE_MAX_BYTES + RECEIPT_PRINT_MAX_BYTES + RECEIPT_THUMBNAIL_MAX_BYTES + 64 * 1024;

const json = (result: ActionResult<unknown>, status: number) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
const notFound = () => json(fail("not_found", "This receipt was not found."), 404);

const bytes = async (value: FormDataEntryValue | null) => (value instanceof Blob ? new Uint8Array(await value.arrayBuffer()) : null);

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json(fail("forbidden", "That upload did not come from this app."), 403);
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("signed_out", "Sign in again to upload."), 401);
  if (!receiptsOpenFor(await getReceiptsOpenTo(), session)) return notFound();
  const length = Number(request.headers.get("content-length") ?? "");
  if (!Number.isFinite(length) || length <= 0) return json(fail("invalid", "The upload was empty."), 411);
  if (length > MAX_BODY) return json(fail("too_large", RECEIPT_TOO_LARGE), 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(fail("invalid", "The upload did not arrive whole."), 400);
  }
  // Another person is signed in on this phone now: the photo waits for the one who took it.
  if (form.get("owner") !== session.userId) return json(fail("other_person", "This photo was taken by someone else."), 401);
  const original = await bytes(form.get("original"));
  if (!original) return json(fail("invalid", "Choose a file."), 400);
  try {
    const result = await addReceiptFile(actorFromSession(session), {
      receiptId: String(form.get("receiptId") ?? ""),
      fileId: String(form.get("fileId") ?? ""),
      append: form.get("append") === "1",
      last: form.get("last") === "1",
      original,
      readable: await bytes(form.get("readable")),
      print: await bytes(form.get("print")),
      thumbnail: await bytes(form.get("thumbnail")),
    });
    if (result.ok) return json(result, 200);
    return json(result, result.error.code === "not_found" ? 404 : result.error.code === "too_large" ? 413 : 422);
  } catch (error) {
    if (isAccessRefused(error)) return json(fail("forbidden", error.message), 403);
    console.error("receipt.upload_failed", errorFields(error));
    return json(fail("failed", "The upload failed. Try again."), 500);
  }
}
