import * as z from "zod";
import { actorFromSession } from "@/data/access";
import { writeRolePosts } from "@/data/access/role-posts";
import { errorFields } from "@/data/core/log";
import { fail, type ActionResult } from "@/data/core/result";
import { POST_PIECES } from "@/data/hiring/role-posts-model";
import { isSameOrigin } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";

export const dynamic = "force-dynamic";

const bodySchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("auto") }),
  z.object({ mode: z.literal("again"), piece: z.enum(POST_PIECES) }),
  z.object({ mode: z.literal("other"), request: z.string().max(2000) }),
]);

const json = (result: ActionResult<unknown>, status = 200) => Response.json(result, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST /roles/<roleId>/boards/write: writes the posting kit and posts. A route
 * and not a server action, so a long write never holds up the page's other
 * saves. Same-origin with a staff session; `role.manage` is checked in the data
 * access layer.
 */
export async function POST(request: Request, { params }: { params: Promise<{ roleId: string }> }) {
  if (!isSameOrigin(request)) return json(fail("forbidden", "You do not have permission to do that."), 403);
  const session = await staffSessionFrom(request.headers);
  if (!session) return json(fail("unauthorized", "Sign in again."), 401);
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return json(fail("invalid_input", "Check what you asked for."), 400);
  const { roleId } = await params;
  try {
    const kind = body.data.mode === "auto" ? ({ mode: "auto", settle: false } as const) : body.data;
    return json(await writeRolePosts(actorFromSession(session), roleId, kind));
  } catch (error) {
    console.error("role_posts.write_failed", errorFields(error));
    return json(fail("save_failed", "The writing didn't work. Try again later."), 500);
  }
}
