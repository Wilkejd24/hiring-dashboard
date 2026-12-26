import { actorFromSession, isAccessRefused } from "@/data/access";
import { startOwnCalendarConnect } from "@/data/access/staff-calendar";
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

const back = (notice: "failed" | "not_set_up") => see(`/my-calendar?notice=${notice}`);

/** POST /my-calendar/connect (story 15.1): as the church connect, for the signed-in person's own calendar, free/busy only. Google returns to the same registered callback. */
export async function POST(request: Request): Promise<Response> {
  if (!fromThisApp(request)) return new Response("Start the connection from the hiring dashboard.", { status: 403 });
  const session = await staffSessionFrom(request.headers);
  if (!session) return new Response("Your session ended. Sign in again.", { status: 401 });
  try {
    const started = await startOwnCalendarConnect(actorFromSession(session));
    const redirect = redirectUri();
    if (!isGoogleConfigured()) return back("not_set_up");
    if (!redirect) return back("failed");

    const state = randomUrlToken();
    const verifier = randomUrlToken();
    const cookie = await signOAuthCookie({ state, verifier, userId: started.userId, self: true }, new Date());
    const url = await authorizeUrl({ state, codeChallenge: await codeChallengeFor(verifier), redirectUri: redirect, self: true });
    return see(url, oauthCookieHeader(cookie));
  } catch (error) {
    if (isAccessRefused(error)) return new Response("You do not have permission to do that.", { status: 403 });
    console.error("calendar.own_connect_failed", errorFields(error));
    return back("failed");
  }
}
