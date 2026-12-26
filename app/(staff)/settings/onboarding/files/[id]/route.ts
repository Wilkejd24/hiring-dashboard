import { actorFromSession, isAccessRefused } from "@/data/access";
import { openCompanyFile } from "@/data/access/onboarding-company-files";
import { errorFields } from "@/data/core/log";
import { contentDisposition } from "@/data/http/content-disposition";
import { staffSessionFrom } from "@/data/identity/session";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

/**
 * GET /settings/onboarding/files/<id> (Epic 8 cleanup): staff who manage onboarding open a stored company file (a handbook a
 * template task attaches), to check what the new hire will read. Needs a staff session and `onboarding.manage`
 * (a refusal is recorded); a removed or unknown file is a 404. Not cached, not indexed.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const session = await staffSessionFrom(request.headers);
  if (!session) return new Response("Sign in again.", { status: 401, headers: NO_STORE });
  const { id } = await params;
  try {
    const file = await openCompanyFile(actorFromSession(session), id);
    if (!file) return new Response("Not found", { status: 404, headers: NO_STORE });
    return new Response(file.body, {
      headers: {
        ...NO_STORE,
        "Content-Type": file.contentType,
        "Content-Length": String(file.size),
        "Content-Disposition": contentDisposition("inline", file.fileName),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    if (isAccessRefused(error)) return new Response("Not allowed", { status: 403, headers: NO_STORE });
    console.error("onboarding file open failed", errorFields(error));
    return new Response("Couldn't open the file.", { status: 500, headers: NO_STORE });
  }
}
