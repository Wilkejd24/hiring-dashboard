import { actorFromSession, isAccessRefused } from "@/src/access";
import { readReceipt } from "@/src/access/receipts-add";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { isSameOrigin } from "@/src/http/same-origin";
import { staffSessionFrom } from "@/src/identity/session";

/**
 * Reads one receipt (story 21.2). A route and not a server action: a reading takes a while, server actions run one at
 * a time, and uploading never waits for it. The page asks for it after an upload and again while a receipt waits.
 */

const json = (result: ActionResult<unknown>, status: number) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json(fail("forbidden", "That request did not come from this app."), 403);
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("signed_out", "Sign in again."), 401);
  try {
    const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
    const outcome = await readReceipt(actorFromSession(session), String(body?.id ?? ""));
    return outcome ? json(ok(outcome), 200) : json(fail("not_found", "This receipt was not found."), 404);
  } catch (error) {
    if (isAccessRefused(error)) return json(fail("not_found", "This receipt was not found."), 404);
    console.error("receipt.read_failed", errorFields(error));
    return json(fail("failed", "Reading failed."), 500);
  }
}
