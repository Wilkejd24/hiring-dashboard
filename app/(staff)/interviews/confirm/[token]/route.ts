import { actorFromSession } from "@/src/access";
import { confirmWithToken } from "@/src/access/interview-confirm";
import { errorFields } from "@/src/core/log";
import { staffSessionFrom } from "@/src/identity/session";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

function redirect(request: Request, path: string): Response {
  return new Response(null, { status: 303, headers: { Location: new URL(path, request.url).toString(), ...NO_STORE } });
}

/**
 * GET /interviews/confirm/<token> (Epic 14, story 14.5): the one-click Confirm in the "time requested" email.
 * Email scanners (Gmail, Outlook Safe Links) open links by themselves and have no session, so a request
 * with no signed-in staff user NEVER confirms: it goes to sign-in and comes back here afterwards. A signed-in
 * user with `message.send` and a good token confirms through the same code as the profile's Confirm button, then
 * lands on the profile with a banner (`?notice=`). The token is signed, bound to the interview, the requested time
 * and this user, and ends when the interview changes or the time passes. The token is never logged.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  const staff = await staffSessionFrom(request.headers);
  if (!staff) return redirect(request, `/sign-in?next=${encodeURIComponent(`/interviews/confirm/${token}`)}`);
  try {
    const result = await confirmWithToken(actorFromSession(staff), token);
    if (result.kind === "confirmed") {
      return redirect(request, `/roles/${result.roleId}/applications/${result.applicationId}?notice=${result.busyWarning ? "confirmed_busy" : result.unreadable ? "confirmed_unread" : "confirmed"}`);
    }
    if (result.roleId && result.applicationId) return redirect(request, `/roles/${result.roleId}/applications/${result.applicationId}?notice=request_${result.reason}`);
    return redirect(request, "/?notice=request_invalid");
  } catch (error) {
    console.error("interview.confirm_link_failed", errorFields(error));
    return redirect(request, "/?notice=request_failed");
  }
}
