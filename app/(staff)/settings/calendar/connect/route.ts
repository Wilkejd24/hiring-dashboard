import { actorFromSession, isAccessRefused } from "@/data/access";
import { startCalendarConnect } from "@/data/access/calendar-connect";
import { type CalendarNoticeCode } from "@/data/access/calendar-notices";
import { errorFields } from "@/data/core/log";
import { isSameOrigin } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";
import { authorizeUrl } from "@/data/platform/google-calendar/authorization";
import {
  codeChallengeFor,
  oauthCookieHeader,
  randomUrlToken,
  signOAuthCookie,
} from "@/data/platform/google-calendar/oauth-handshake";
import { isGoogleConfigured, redirectUri } from "@/data/platform/google-calendar/settings";

export const dynamic = "force-dynamic";

function see(location: string, cookie?: string): Response {
  const headers = new Headers({ location });
  if (cookie) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}

/**
 * The app sends `Referrer-Policy: no-referrer`, so a browser's own form POST carries `Origin: null`.
 * That is accepted only with `Sec-Fetch-Site: same-origin`, which a page on another site cannot forge.
 */
function fromThisApp(request: Request): boolean {
  if (isSameOrigin(request)) return true;
  return request.headers.get("origin") === "null" && request.headers.get("sec-fetch-site") === "same-origin";
}

const back = (notice: CalendarNoticeCode) => see(`/settings/calendar?notice=${notice}`);

/**
 * POST /settings/calendar/connect (story 14.1, E14-REQ-02): starts the Google
 * OAuth flow (authorization code with PKCE). Same-origin only, `role.manage`
 * only. Sets the signed 10-minute `hd_gcal_oauth` cookie holding the state and
 * the PKCE verifier, then answers 303 to Google. Connect while connected is
 * refused; while Reconnect is needed it runs the same flow.
 */
export async function POST(request: Request): Promise<Response> {
  if (!fromThisApp(request)) return new Response("Start the connection from the hiring dashboard.", { status: 403 });
  const session = await staffSessionFrom(request.headers);
  if (!session) return new Response("Your session ended. Sign in again.", { status: 401 });
  try {
    const started = await startCalendarConnect(actorFromSession(session));
    if (!started.ok) return back(started.notice);
    const redirect = redirectUri();
    if (!isGoogleConfigured()) return back("not_set_up");
    if (!redirect) return back("failed");

    const state = randomUrlToken();
    const verifier = randomUrlToken();
    const cookie = await signOAuthCookie({ state, verifier, userId: started.userId }, new Date());
    const url = await authorizeUrl({ state, codeChallenge: await codeChallengeFor(verifier), redirectUri: redirect });
    return see(url, oauthCookieHeader(cookie));
  } catch (error) {
    if (isAccessRefused(error)) return new Response("You do not have permission to do that.", { status: 403 });
    console.error("calendar.connect_failed", errorFields(error));
    return back("failed");
  }
}
