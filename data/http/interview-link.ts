import { actorFromSession, assertAccess, isAccessRefused } from "@/data/access";
import { answerWithToken, needsEveryone } from "@/data/access/interview-answer-link";
import { type AnswerOutcome } from "@/data/access/interview-answers";
import { confirmWithToken } from "@/data/access/interview-confirm-link";
import { splitAddresses } from "@/data/core/addresses";
import { errorFields } from "@/data/core/log";
import { readConfirmToken } from "@/data/hiring/confirm-token";
import { staffSessionFrom } from "@/data/identity/session";

const NO_STORE = { "Cache-Control": "private, no-store" };

function redirect(request: Request, path: string): Response {
  return new Response(null, { status: 303, headers: { Location: new URL(path, splitAddresses()?.staff ?? request.url).toString(), ...NO_STORE } });
}

const profile = (roleId: string, applicationId: string, notice: string) => `/roles/${roleId}/applications/${applicationId}?notice=${notice}`;

function noticeOf(outcome: AnswerOutcome): string {
  if (outcome.kind === "booked") return outcome.busyWarning ? "confirmed_busy" : outcome.unreadable ? "confirmed_unread" : "confirmed";
  return `answer_${outcome.kind}`;
}

/**
 * The staff email's one-click links (stories 14.5 and 15.3): `/interviews/confirm/<token>` and
 * `/interviews/decline/<token>`. Email scanners (Gmail, Outlook Safe Links) open links by themselves and
 * have no session, so a request with no signed-in staff user NEVER confirms, declines or books: it goes to
 * sign-in and comes back. A signed-in user with a good token acts through the same code as the card's
 * buttons, then lands on the profile with a banner (`?notice=`). The token is never logged.
 */
export async function interviewLink(request: Request, token: string, path: "confirm" | "decline"): Promise<Response> {
  const staff = await staffSessionFrom(request.headers);
  if (!staff) return redirect(request, `/sign-in?next=${encodeURIComponent(`/interviews/${path}/${token}`)}`);
  try {
    const actor = actorFromSession(staff);
    // Refused before the token is read, so nothing is said about any interview (story 19.1).
    await assertAccess(actor, { permission: "candidate.view", action: "interview.link_opened", record: { type: "interview" } });
    const claims = await readConfirmToken(token);
    if (path === "decline" || (claims && (await needsEveryone(claims.i)))) {
      const result = await answerWithToken(actor, token, path === "decline" ? "declined" : "confirmed");
      if (result.kind === "answered") return redirect(request, profile(result.outcome.roleId, result.outcome.applicationId, noticeOf(result.outcome)));
      if (result.roleId && result.applicationId) return redirect(request, profile(result.roleId, result.applicationId, `request_${result.reason}`));
      return redirect(request, "/today?notice=request_invalid");
    }
    const result = await confirmWithToken(actor, token);
    if (result.kind === "confirmed") return redirect(request, profile(result.roleId, result.applicationId, result.busyWarning ? "confirmed_busy" : result.unreadable ? "confirmed_unread" : "confirmed"));
    if (result.roleId && result.applicationId) return redirect(request, profile(result.roleId, result.applicationId, `request_${result.reason}`));
    return redirect(request, "/today?notice=request_invalid");
  } catch (error) {
    if (isAccessRefused(error)) return new Response("You do not have permission to do that.", { status: 403, headers: NO_STORE });
    console.error("interview.confirm_link_failed", errorFields(error));
    return redirect(request, "/today?notice=request_failed");
  }
}
