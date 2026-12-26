import { runOnboardingReminders } from "@/data/access/onboarding-reminders";
import { bearerToken, verifyJobToken } from "@/data/core/job-token";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/onboarding-reminders (story 8.7, E08-REQ-49..52): the Worker's one-minute tick calls this through the
 * app's own fetch, once a day at 08:07 church time, with a 60-second `onboarding_reminders` job token. A missing,
 * expired, forged or other job's token gets 404 and nothing runs. The answer holds only counts. Running it twice
 * the same day sends nothing more (each reminder is claimed once).
 */
export async function POST(request: Request): Promise<Response> {
  if (!(await verifyJobToken(bearerToken(request.headers.get("authorization")), "onboarding_reminders", new Date()))) return notFound();
  try {
    return Response.json(await runOnboardingReminders(new Date()), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("onboarding_reminders.failed", errorFields(error));
    return Response.json({ error: "failed" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
