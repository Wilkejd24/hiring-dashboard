import { APPLICANT_COOKIE, APPLICANT_COOKIE_MAX_AGE, openApplicantLink } from "@/src/access/applicant";
import { errorFields } from "@/src/core/log";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** `Secure` everywhere except plain http on localhost (local runs and e2e). */
function secureCookie(request: Request): boolean {
  const url = new URL(request.url);
  return !(url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1"));
}

/**
 * GET /my/open/<token> (E04-REQ-17, 18, 21, AD-E4-2): the emailed personal
 * link. A working token is set as the path-scoped `hd_applicant` cookie and
 * the browser is sent to `/my` (303), so the token leaves the address bar and
 * history. A refused token sets no cookie and goes to `/my/expired`. The
 * token is never logged.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }): Promise<Response> {
  const { token } = await params;
  let ok = false;
  try {
    ok = await openApplicantLink(token, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
  } catch (error) {
    console.error("applicant_link.open_failed", errorFields(error));
  }
  if (!ok) return new Response(null, { status: 303, headers: { ...NO_STORE, Location: "/my/expired" } });
  const cookie = [
    `${APPLICANT_COOKIE}=${token}`,
    "HttpOnly",
    ...(secureCookie(request) ? ["Secure"] : []),
    "SameSite=Lax",
    "Path=/my",
    `Max-Age=${APPLICANT_COOKIE_MAX_AGE}`,
  ].join("; ");
  return new Response(null, { status: 303, headers: { ...NO_STORE, Location: "/my", "Set-Cookie": cookie } });
}
