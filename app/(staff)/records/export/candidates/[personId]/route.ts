import { actorFromSession } from "@/src/access";
import { exportCandidate } from "@/src/access/exports";
import { errorFields } from "@/src/core/log";
import { contentDisposition } from "@/src/http/content-disposition";
import { isSameSiteNavigation } from "@/src/http/same-origin";
import { staffSessionFrom } from "@/src/identity/session";

export const dynamic = "force-dynamic";

/** Every answer of an export route: never cached, never indexed. */
const EXPORT_HEADERS = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" };

const text = (status: number, message: string) =>
  new Response(message, { status, headers: { ...EXPORT_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });

/**
 * GET /records/export/candidates/<personId> (story 6.8, E06-REQ-16..21):
 * streams one candidate's ZIP to a signed-in user with `record.manage`. A
 * request the browser marks cross-site is refused unread; no session is 401;
 * the data access layer refuses (403, recorded) or finds nothing (404).
 */
export async function GET(request: Request, { params }: { params: Promise<{ personId: string }> }): Promise<Response> {
  if (!isSameSiteNavigation(request)) return text(403, "Start the export from the hiring dashboard.");
  const session = await staffSessionFrom(request.headers);
  if (!session) return text(401, "Your session ended. Sign in again.");
  const { personId } = await params;
  try {
    const result = await exportCandidate(actorFromSession(session), personId);
    if (!result.ok) return text(result.status, result.message);
    return new Response(result.body, {
      status: 200,
      headers: { ...EXPORT_HEADERS, "Content-Type": "application/zip", "Content-Disposition": contentDisposition("attachment", result.fileName) },
    });
  } catch (error) {
    console.error("record.export_failed", errorFields(error));
    return text(500, "The export couldn't be made. Try again.");
  }
}
