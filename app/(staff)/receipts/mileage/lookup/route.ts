import { actorFromSession } from "@/data/access";
import { namePlaceHere, routeBetween, searchForPlaces } from "@/data/access/receipts-mileage";
import { errorFields } from "@/data/core/log";
import { fail } from "@/data/core/result";
import { isSameOrigin } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";

export const dynamic = "force-dynamic";

const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

/**
 * Place search, "Here" and driving miles for the mileage pages (story 21.3). A POST, so no search text or point is ever
 * in an address that gets logged. A route, not a server action: searches run while the person types, and actions wait
 * for each other.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return answer(fail("forbidden", "Search from the mileage page."), 403);
  try {
    const staff = await staffSessionFrom(request.headers);
    if (!staff) return answer(fail("signed_out", "Sign in again."), 401);
    const actor = actorFromSession(staff);
    const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    // Without Receipts it answers as a page that isn't there.
    const found = <T extends { ok: boolean; error?: { code: string } }>(result: T) => answer(result, ["not_found", "forbidden"].includes(result.error?.code ?? "") ? 404 : 200);
    if (body.kind === "search") return found(await searchForPlaces(actor, { q: body.q, near: body.near, areasOnly: body.areasOnly }));
    if (body.kind === "here") return found(await namePlaceHere(actor, body.point));
    if (body.kind === "route") return found(await routeBetween(actor, body.from, body.to));
    return answer(fail("invalid_input", "Search from the mileage page."), 400);
  } catch (error) {
    console.error("mileage lookup failed", errorFields(error));
    return answer(fail("down", "Search isn’t working right now. Type the place and the miles."), 500);
  }
}
