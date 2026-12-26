import { APPLICANT_COOKIE, getFirstDayIcs } from "@/data/access/applicant";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };
const PLAIN = { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" };

/**
 * GET /my/first-day/ics (story 20.1): "Add to my calendar" for the application the `hd_applicant` cookie's link
 * opens. A link that no longer works is a 403; no open welcome page is a 404.
 */
export async function GET(request: Request): Promise<Response> {
  let token: string | null = null;
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) token = rest.join("=") || null;
  }
  let result;
  try {
    result = await getFirstDayIcs(token, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
  } catch (error) {
    console.error("first_day.ics_failed", errorFields(error));
    return new Response("Please try again in a few minutes.", { status: 503, headers: { ...PLAIN, "Retry-After": "120" } });
  }
  if (result.state === "refused") return new Response("This link no longer works.", { status: 403, headers: PLAIN });
  if (result.state === "not_found") return new Response("Not found.", { status: 404, headers: PLAIN });
  return new Response(result.text, {
    headers: { ...NO_STORE, "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="${result.filename}"` },
  });
}
