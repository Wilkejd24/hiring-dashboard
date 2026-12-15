import { pruneIntakeAttempts } from "@/src/access/public";
import { sweepPendingText } from "@/src/access/text-extraction";
import { bearerToken, verifyJobToken } from "@/src/core/job-token";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/text-sweep (story 2.5): the Worker's 15-minute cron calls
 * this through the app's own fetch with a 60-second job token. A missing,
 * expired or forged token gets 404 and nothing runs. The same tick also
 * deletes public intake attempts older than 2 days (story 4.1, AD-E4-4).
 * The answer holds only counts and statuses, never document text.
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await verifyJobToken(bearerToken(request.headers.get("authorization")), "text_sweep", new Date()))) return notFound();
  const saved = await sweepPendingText(new Date());
  const pruned = await pruneIntakeAttempts(new Date());
  return Response.json(
    { extracted: saved.length, statuses: saved.map((s) => s.status), intakeAttemptsPruned: pruned },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
