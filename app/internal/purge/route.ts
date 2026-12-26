import { removeUnsentUploads } from "@/data/access/attachment-uploads";
import { runDailyPurge } from "@/data/access/purge";
import { bearerToken, verifyJobToken } from "@/data/core/job-token";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/purge (story 6.7): the Worker's daily cron calls this
 * through the app's own fetch with a 60-second `purge` job token. A missing,
 * expired, forged or other job's token gets 404 and nothing runs. The answer
 * holds only counts (E06-REQ-14). It also removes request attachments picked
 * and never sent (story 22.13), which does not wait for the purge's start date.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await verifyJobToken(bearerToken(request.headers.get("authorization")), "purge", new Date()))) return notFound();
  await removeUnsentUploads(new Date()).catch((error) => console.error("communication_attachment.unsent_failed", errorFields(error)));
  const run = await runDailyPurge(new Date());
  return Response.json(run, { headers: { "Cache-Control": "no-store" } });
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
