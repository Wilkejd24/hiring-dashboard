import { fail, type ActionResult } from "@/data/core/result";
import { can, type Permission } from "@/data/identity/permissions";
import { staffSessionFrom, type StaffSession } from "@/data/identity/session";
import { isSameOrigin } from "./same-origin";

/**
 * The door of an upload route for someone signed in: same origin, session, permission and length, all checked before
 * the body is read (stories 21.2 and 22.13).
 */

export const uploadJson = (result: ActionResult<unknown>, status: number) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });

export const bytesOf = async (value: FormDataEntryValue | null) => (value instanceof Blob ? new Uint8Array(await value.arrayBuffer()) : null);

type Rules = { permission: Permission; maxBytes: number; tooLarge: string; notFound: string };

export async function readStaffUpload(request: Request, rules: Rules): Promise<{ refused: Response } | { session: StaffSession; form: FormData }> {
  const no = (code: string, message: string, status: number) => ({ refused: uploadJson(fail(code, message), status) });
  if (!isSameOrigin(request)) return no("forbidden", "That upload did not come from this app.", 403);
  const session = await staffSessionFrom(request.headers);
  if (!session) return no("signed_out", "Sign in again to upload.", 401);
  if (!can(session, rules.permission)) return no("not_found", rules.notFound, 404);
  const length = Number(request.headers.get("content-length") ?? "");
  if (!Number.isFinite(length) || length <= 0) return no("invalid", "The upload was empty.", 411);
  if (length > rules.maxBytes) return no("too_large", rules.tooLarge, 413);
  try {
    return { session, form: await request.formData() };
  } catch {
    return no("invalid", "The upload did not arrive whole.", 400);
  }
}
