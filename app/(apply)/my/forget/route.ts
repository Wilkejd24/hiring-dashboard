import { clearedApplicantCookie } from "@/data/access/applicant";

export const dynamic = "force-dynamic";

/**
 * GET /my/forget: `/my` sends a browser here when its `hd_applicant` cookie
 * holds a link that no longer works. The cookie is removed (so later visits
 * are not refused and recorded again) and the browser goes to `/my/expired`.
 */
export async function GET(): Promise<Response> {
  return new Response(null, {
    status: 303,
    headers: { "Cache-Control": "private, no-store", Location: "/my/expired", "Set-Cookie": clearedApplicantCookie() },
  });
}
