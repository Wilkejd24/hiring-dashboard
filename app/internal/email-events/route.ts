import { MAX_EVENT_BYTES, recordEmailEvent } from "@/data/access/email-events";
import { errorFields } from "@/data/core/log";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

/**
 * POST /internal/email-events (story 9.5, E09-REQ-18): the email service's signed delivery events (delivered,
 * bounced, reported as unwanted). An unsigned, wrongly signed or stale request gets 401 and nothing is stored. The
 * answer carries no data. The signing secret is the Worker secret `EMAIL_WEBHOOK_SECRET`.
 */
export async function POST(request: Request): Promise<Response> {
  try {
    // Refuse a large body before reading it, and verify the signature over the bytes as they arrived.
    const length = Number(request.headers.get("content-length"));
    if (!Number.isFinite(length) || length > MAX_EVENT_BYTES) return new Response(null, { status: length > MAX_EVENT_BYTES ? 413 : 401, headers: { "Cache-Control": "no-store" } });
    const answer = await recordEmailEvent(request.headers, new Uint8Array(await request.arrayBuffer()));
    return new Response(null, { status: answer.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("email_events.failed", errorFields(error));
    // A failure on our side: the service retries a non-2xx answer.
    return new Response(null, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}

/** Any other method looks like no route at all. */
export async function GET(): Promise<Response> {
  return notFound();
}
