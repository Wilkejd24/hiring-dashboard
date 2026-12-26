import { reviewCredential } from "@/data/access/review";
import {
  cookieSecure,
  pendingCookieName,
  reviewCookiePath,
  serializeCookie,
  viewerCookie,
  viewerCookieName,
} from "@/data/core/review-session";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

const empty = (status: number, cookies: string[] = []) => {
  const headers = new Headers({ "Cache-Control": "no-store" });
  for (const c of cookies) headers.append("Set-Cookie", c);
  return new Response(null, { status, headers });
};

function cookieReader(request: Request) {
  const all = new Map<string, string>();
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0) all.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  return (name: string) => all.get(name);
}

/**
 * POST /review/<linkId>/session (AD-26): re-issues a valid viewer cookie with
 * a fresh 90 days, called once by each review page that rendered for a live
 * link. Signs nothing new for a missing or bad cookie. Liveness stays with
 * the database on every page.
 */
export async function POST(request: Request, { params }: { params: Promise<{ linkId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return empty(403);
  const { linkId } = await params;
  const credential = await reviewCredential(linkId, cookieReader(request));
  if (credential.kind !== "viewer") return empty(204);
  const cookie = await viewerCookie(linkId, credential.actor.viewerId, new Date(), cookieSecure(request.url));
  return empty(204, [serializeCookie(cookie)]);
}

/** DELETE: the dead-link page clears both cookies of the link (AD-25). */
export async function DELETE(request: Request, { params }: { params: Promise<{ linkId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return empty(403);
  const { linkId } = await params;
  if (!/^[0-9a-f-]{36}$/.test(linkId)) return empty(204);
  const secure = cookieSecure(request.url);
  const path = reviewCookiePath(linkId);
  return empty(204, [
    serializeCookie({ name: viewerCookieName(linkId), value: "", path, maxAge: 0, secure }),
    serializeCookie({ name: pendingCookieName(linkId), value: "", path, maxAge: 0, secure }),
  ]);
}
