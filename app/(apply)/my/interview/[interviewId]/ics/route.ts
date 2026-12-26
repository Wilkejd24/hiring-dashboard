import { APPLICANT_COOKIE, getInterviewIcs } from "@/data/access/applicant";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** The `hd_applicant` cookie's value from the request, or null. */
function cookieToken(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/**
 * GET /my/interview/<interviewId>/ics (E14-REQ-33, INV-8): "Add to calendar". The
 * interview comes from the cookie's application only: another application's
 * interview or one that isn't Scheduled is a 404; a link that no longer works is
 * a 403. The file is `METHOD:PUBLISH` with no attendee. Nothing here is logged
 * but the error's kind.
 */
export async function GET(request: Request, { params }: { params: Promise<{ interviewId: string }> }): Promise<Response> {
  const { interviewId } = await params;
  const token = cookieToken(request);
  let result;
  try {
    result = await getInterviewIcs(token, interviewId, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
  } catch (error) {
    console.error("interview.ics_failed", errorFields(error));
    return new Response("Please try again in a few minutes.", { status: 503, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8", "Retry-After": "120" } });
  }
  if (result.state === "refused") return new Response("This link no longer works.", { status: 403, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
  if (result.state === "not_found") return new Response("Not found.", { status: 404, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(result.text, {
    status: 200,
    headers: { ...NO_STORE, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${result.filename}"` },
  });
}
