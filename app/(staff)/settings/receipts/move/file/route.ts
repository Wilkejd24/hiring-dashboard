import { actorFromSession } from "@/data/access";
import { storeMoveFile } from "@/data/access/receipts-move";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { isSameOrigin } from "@/data/http/same-origin";
import { can } from "@/data/identity/permissions";
import { staffSessionFrom } from "@/data/identity/session";
import { RECEIPT_FILE_MAX_BYTES } from "@/data/receipts/model";

/** One copy of one file from the old receipt app's backup (story 21.6). Access is checked before the body is read. */

const MAX_BODY = RECEIPT_FILE_MAX_BYTES + 64 * 1024;

const json = (result: ActionResult<unknown>, status: number) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json(fail("forbidden", "That did not come from this app."), 403);
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("signed_out", "You were signed out. Sign in again, then start the move again; it carries on."), 401);
  if (!can(session, "receipts.move")) return json(fail("forbidden", "You do not have permission to do that."), 403);
  const length = Number(request.headers.get("content-length") ?? "");
  if (!Number.isFinite(length) || length <= 0) return json(fail("invalid", "The file was empty."), 411);
  if (length > MAX_BODY) return json(fail("too_large", "A file is larger than the limit."), 413);
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json(fail("invalid", "The file did not arrive whole. Try again."), 400);
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) return json(fail("invalid", "The file was empty."), 400);
  try {
    const result = await storeMoveFile(actorFromSession(session), {
      fileId: String(form.get("fileId") ?? ""),
      slot: String(form.get("slot") ?? ""),
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
    return json(result, result.ok ? 200 : result.error.code === "forbidden" ? 403 : 422);
  } catch (error) {
    console.error("receipt_move.file_failed", errorFields(error));
    return json(fail("failed", "A file didn't upload. Try again; it carries on where it stopped."), 500);
  }
}
