import { actorFromSession, isAccessRefused } from "@/data/access";
import { completeCalendarConnection } from "@/data/access/calendar-connect";
import { completeOwnCalendarConnection } from "@/data/access/staff-calendar";
import { errorFields } from "@/data/core/log";
import { staffSessionFrom } from "@/data/identity/session";
import { oauthCookieFrom, oauthCookieHeader, verifyOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { redirectUri } from "@/data/platform/google-calendar/settings";

export const dynamic = "force-dynamic";

function see(location: string): Response {
  // Every answer clears the OAuth cookie (E14-REQ-03).
  const headers = new Headers({ location });
  headers.append("set-cookie", oauthCookieHeader(null));
  return new Response(null, { status: 303, headers });
}

/**
 * GET /settings/calendar/callback (story 14.1, E14-REQ-03, 04): where Google
 * sends the browser back. This is a cross-site GET, so it does not use the
 * same-site check; the signed state cookie and PKCE protect it. It needs a
 * staff session with `role.manage`, then stores the sealed refresh token or
 * stores nothing. The page shows the result by a short code, never by text from
 * the query. A code, token or error text from Google is never logged.
 */
export async function GET(request: Request): Promise<Response> {
  const session = await staffSessionFrom(request.headers);
  if (!session) return see("/sign-in");
  const query = new URL(request.url).searchParams;
  const redirect = redirectUri();
  try {
    if (!redirect) return see("/settings/calendar?notice=failed");
    const input = {
      cookie: oauthCookieFrom(request.headers.get("cookie")),
      code: query.get("code"),
      state: query.get("state"),
      error: query.get("error"),
      redirectUri: redirect,
    };
    // Story 15.1: a person's own calendar comes back to the same registered address; the signed cookie says which.
    if ((await verifyOAuthCookie(input.cookie, new Date()))?.self) {
      const own = await completeOwnCalendarConnection(actorFromSession(session), input);
      return see(`/my-calendar?notice=${own.notice}`);
    }
    const { notice } = await completeCalendarConnection(actorFromSession(session), input);
    return see(`/settings/calendar?notice=${notice}`);
  } catch (error) {
    // A refused user lands on the tab, which shows Not allowed (the refusal is recorded).
    if (isAccessRefused(error)) return see("/settings/calendar");
    console.error("calendar.callback_failed", errorFields(error));
    return see("/settings/calendar?notice=failed");
  }
}
