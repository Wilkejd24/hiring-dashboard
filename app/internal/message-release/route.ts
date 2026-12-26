import { runMessageRelease } from "@/data/access/messages";
import { bearerToken, verifyJobToken } from "@/data/core/job-token";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/message-release (story 9.4, E09-REQ-11, 17): the Worker's one-minute tick calls this through the
 * app's own fetch with a 60-second `message_release` job token. A missing, expired, forged or other job's token
 * gets 404 and nothing runs. It sends the messages whose 5-minute undo window has ended. The answer holds only counts.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await verifyJobToken(bearerToken(request.headers.get("authorization")), "message_release", new Date()))) return notFound();
  try {
    return Response.json(await runMessageRelease(new Date()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("message_release.failed", errorFields(error));
    return Response.json({ error: "failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
