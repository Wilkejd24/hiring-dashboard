import { actorFromSession } from "@/data/access";
import { exportSystem } from "@/data/access/exports";
import { errorFields } from "@/data/core/log";
import { contentDisposition } from "@/data/http/content-disposition";
import { exportText, exportZip } from "@/data/http/export-response";
import { isSameSiteNavigation } from "@/data/http/same-origin";
import { staffSessionFrom } from "@/data/identity/session";

export const dynamic = "force-dynamic";

/**
 * GET /records/export/system (story 6.9, E06-REQ-18..21): streams the whole
 * system as one ZIP to an admin (`record.export_all`). Cross-site is refused
 * unread; no session is 401; anyone else is refused (403, recorded).
 */
export async function GET(request: Request): Promise<Response> {
  if (!isSameSiteNavigation(request)) return exportText(403, "Start the export from the hiring dashboard.");
  const session = await staffSessionFrom(request.headers);
  if (!session) return exportText(401, "Your session ended. Sign in again.");
  try {
    const result = await exportSystem(actorFromSession(session));
    if (!result.ok) return exportText(result.status, result.message);
    return exportZip(result.body, contentDisposition("attachment", result.fileName));
  } catch (error) {
    console.error("record.export_failed", errorFields(error));
    return exportText(500, "The export couldn't be made. Try again.");
  }
}
