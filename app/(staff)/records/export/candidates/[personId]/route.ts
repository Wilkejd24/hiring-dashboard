import { actorFromSession } from "@/data/access";
import { exportCandidate } from "@/data/access/exports";
import { errorFields } from "@/data/core/log";
import { contentDisposition } from "@/data/http/content-disposition";
import { exportText, exportZip } from "@/data/http/export-response";
import { isSameSiteNavigation } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";

export const dynamic = "force-dynamic";

/**
 * GET /records/export/candidates/<personId> (story 6.8, E06-REQ-16..21):
 * streams one candidate's ZIP to a signed-in user with `record.manage`. A
 * request the browser marks cross-site is refused unread; no session is 401;
 * the data access layer refuses (403, recorded) or finds nothing (404).
 */
export async function GET(request: Request, { params }: { params: Promise<{ personId: string }> }): Promise<Response> {
  if (!isSameSiteNavigation(request)) return exportText(403, "Start the export from the hiring dashboard.");
  const session = await staffSessionFrom(request.headers);
  if (!session) return exportText(401, "Your session ended. Sign in again.");
  const { personId } = await params;
  try {
    const result = await exportCandidate(actorFromSession(session), personId);
    if (!result.ok) return exportText(result.status, result.message);
    return exportZip(result.body, contentDisposition("attachment", result.fileName));
  } catch (error) {
    console.error("record.export_failed", errorFields(error));
    return exportText(500, "The export couldn't be made. Try again.");
  }
}
