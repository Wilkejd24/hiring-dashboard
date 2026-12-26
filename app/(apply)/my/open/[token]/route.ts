import { applicantCookie, openApplicantLink } from "@/data/access/applicant";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

const TRY_AGAIN = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>Please try again</title></head><body style="font-family: system-ui, sans-serif; padding: 16px; font-size: 16px; color: #302F2E; background: #F7F2EB"><h1 style="font-size: 22px">We couldn't open your link</h1><p>Please try again in a few minutes.</p></body></html>`;

/**
 * GET /my/open/<token> (E04-REQ-17, 18, 21, AD-E4-2): the emailed personal
 * link. A working token is set as the path-scoped `hd_applicant` cookie
 * (`Secure` when BETTER_AUTH_URL is https) and the browser is sent to `/my`
 * (303), so the token leaves the address bar and history; opening it ends
 * the application's other links. A refused token sets no cookie and goes to
 * `/my/expired`. When the check itself fails (database outage) the answer is
 * 503 "try again". The token is never logged.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  let ok: boolean;
  try {
    ok = await openApplicantLink(token, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
  } catch (error) {
    console.error("applicant_link.open_failed", errorFields(error));
    return new Response(TRY_AGAIN, { status: 503, headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", "Retry-After": "120" } });
  }
  if (!ok) return new Response(null, { status: 303, headers: { ...NO_STORE, Location: "/my/expired" } });
  return new Response(null, { status: 303, headers: { ...NO_STORE, Location: "/my", "Set-Cookie": applicantCookie(token) } });
}
