import { openShareLink } from "@/data/access/review";
import { errorFields } from "@/data/core/log";
import { cookieSecure, pendingCookie, serializeCookie } from "@/data/core/review-session";
import { clientAddress } from "@/data/http/client-address";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

const MAX_BODY = 1024;

const json = (body: unknown, status: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra },
  });

/**
 * POST /r/open (AD-26, AD-28, T10): `{token}` from the `/r` page. A foreign
 * `Origin` is refused (403) before anything is read or written. Unknown,
 * revoked and ended links all answer 404 `{ok: false}` (one dead page, E03-REQ-22);
 * a throttled address 429. A live link answers `{ok: true, next: "/review/<linkId>"}`
 * and sets the 30-minute pending cookie for that link's path. The token is
 * never logged and never returned. Always `Cache-Control: no-store`.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json({ ok: false }, 403);
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > MAX_BODY) return json({ ok: false }, 413);
  let token: unknown = null;
  try {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ ok: false }, 413);
    const body = JSON.parse(text) as { token?: unknown } | null;
    token = body && typeof body === "object" ? body.token : null;
  } catch {
    token = null;
  }
  try {
    const now = new Date();
    const result = await openShareLink(token, clientAddress(request.headers), now);
    if (result.kind === "throttled") return json({ ok: false }, 429);
    if (result.kind === "dead") return json({ ok: false }, 404);
    const cookie = await pendingCookie(result.linkId, now, cookieSecure(request.url));
    return json({ ok: true, next: `/review/${result.linkId}` }, 200, { "Set-Cookie": serializeCookie(cookie) });
  } catch (error) {
    console.error("share_link.open_failed", errorFields(error));
    return json({ ok: false }, 500);
  }
}

/** A GET answers 404 like no route at all. */
export async function GET(): Promise<Response> {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}
