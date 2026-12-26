import { actorFromSession, isAccessRefused } from "@/data/access";
import { uploadAttachment } from "@/data/access/attachment-uploads";
import { REQUEST_GONE } from "@/data/access/communications-requests";
import { ATTACHMENT_MAX_BYTES, SMALL_PICTURE_MAX_BYTES, TOO_LARGE } from "@/data/communications/attachment-model";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { bytesOf, readStaffUpload, uploadJson } from "@/data/http/staff-upload";

/**
 * Story 22.13: one picked file, with the browser's small picture of it when it made one. A route, not a server action,
 * so access and length are checked before the body is read.
 */

const MAX_BODY = ATTACHMENT_MAX_BYTES + SMALL_PICTURE_MAX_BYTES + 64 * 1024;
const STATUS: Record<string, number> = { too_large: 413, too_many: 429 };

export async function POST(request: Request) {
  const read = await readStaffUpload(request, { permission: "communications.view", maxBytes: MAX_BODY, tooLarge: TOO_LARGE, notFound: REQUEST_GONE });
  if ("refused" in read) return read.refused;
  const { session, form } = read;
  const file = form.get("file");
  const bytes = await bytesOf(file);
  if (!bytes) return uploadJson(fail("invalid", "Choose a file."), 400);
  try {
    const result = await uploadAttachment(actorFromSession(session), {
      spot: String(form.get("spot") ?? ""),
      name: file instanceof File ? file.name : "",
      bytes,
      small: await bytesOf(form.get("small")),
    });
    return uploadJson(result, result.ok ? 200 : (STATUS[result.error.code] ?? 422));
  } catch (error) {
    if (isAccessRefused(error)) return uploadJson(fail("forbidden", error.message), 403);
    console.error("communication_attachment.upload_failed", errorFields(error));
    return uploadJson(fail("failed", "The upload failed. Try again."), 500);
  }
}
