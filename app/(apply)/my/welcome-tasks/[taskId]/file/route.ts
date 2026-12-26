import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { openTaskFile } from "@/data/access/new-hire-tasks";
import { contentDisposition } from "@/data/http/content-disposition";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex, nofollow" };

/**
 * GET /my/welcome-tasks/<taskId>/file (E08-REQ-40, AD-E8-3): the file of a Read and acknowledge task, for the
 * application the `hd_applicant` cookie's link opens only. Not cached, not indexed; a file that isn't theirs is a 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ taskId: string }> }): Promise<Response> {
  const { taskId } = await params;
  let token: string | null = null;
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) token = rest.join("=") || null;
  }
  const file = await openTaskFile(token, taskId, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
  if (file === "refused") return new Response("Your link has stopped working.", { status: 403, headers: NO_STORE });
  if (file === "missing") return new Response("Not found", { status: 404, headers: NO_STORE });
  return new Response(file.body, {
    headers: {
      ...NO_STORE,
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": contentDisposition("inline", file.fileName),
      "X-Content-Type-Options": "nosniff",
    },
  });
}
