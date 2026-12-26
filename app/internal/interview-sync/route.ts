import { runInterviewSync } from "@/data/access/interviews";
import { bearerToken, verifyJobToken } from "@/data/core/job-token";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/interview-sync (Epic 14, story 14.3, E14-REQ-23): the Worker's tick calls this on every 15th minute
 * inside the database hours, through the app's own fetch with a 60-second `interview_sync` job token. A missing,
 * expired, forged or other job's token gets 404 and nothing is read. The run reads Google-made interviews from the
 * calendar and records moves and cancellations made there; it emails nobody. The answer holds only counts.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await verifyJobToken(bearerToken(request.headers.get("authorization")), "interview_sync", new Date()))) return notFound();
  try {
    return Response.json(await runInterviewSync(new Date()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("interview_sync.failed", errorFields(error));
    return Response.json({ error: "failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
