import { actorFromSession } from "@/src/access";
import { checkMovePerson, checkMoveShared, compareMovePerson, movePerson, moveShared, planMoveFiles, takeBackMove, verifyMovedFiles } from "@/src/access/receipts-move";
import { errorFields } from "@/src/core/log";
import { fail, type ActionResult } from "@/src/core/result";
import { isSameOrigin } from "@/src/http/same-origin";
import { can } from "@/src/identity/permissions";
import { staffSessionFrom } from "@/src/identity/session";
import { MOVE_REQUEST_MAX_CHARS } from "@/src/receipts/move/wire";

/**
 * One step of moving from the old receipt app (story 21.6). A route, not a server action: a person's rows can be large.
 * Access is checked before the body is read, and again, with its record, inside each step.
 */

const STEPS: Record<string, (actor: ReturnType<typeof actorFromSession>, body: string) => Promise<ActionResult<unknown>>> = {
  "check-shared": checkMoveShared,
  "check-person": checkMovePerson,
  "move-shared": moveShared,
  "plan-files": planMoveFiles,
  "move-person": movePerson,
  compare: compareMovePerson,
  verify: async (actor, body) => verifyMovedFiles(actor, JSON.parse(body)),
  "take-back": (actor) => takeBackMove(actor),
};

const json = (result: ActionResult<unknown>, status: number) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json(fail("forbidden", "That did not come from this app."), 403);
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("signed_out", "You were signed out. Sign in again, then start the move again; it carries on."), 401);
  if (!can(session, "receipts.set_up")) return json(fail("forbidden", "You do not have permission to do that."), 403);
  const name = new URL(request.url).searchParams.get("step") ?? "";
  const step = Object.hasOwn(STEPS, name) ? STEPS[name] : undefined;
  if (!step) return json(fail("not_found", "There is no such step."), 404);
  // Up to three bytes a character.
  if (Number(request.headers.get("content-length") ?? "0") > MOVE_REQUEST_MAX_CHARS * 3) return json(fail("too_large", "There is too much here for one step."), 413);
  try {
    const result = await step(actorFromSession(session), await request.text());
    return json(result, result.ok ? 200 : result.error.code === "forbidden" ? 403 : 422);
  } catch (error) {
    console.error("receipt_move.step_failed", { step: name, ...errorFields(error) });
    return json(fail("failed", "That didn't work. Try again; it carries on where it stopped."), 500);
  }
}
