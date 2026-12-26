import { requestLinkAgain, type LinkAgainAnswer } from "@/data/access/applicant";
import { errorFields } from "@/data/core/log";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

/** The form holds one email address and the honeypot: anything larger is not ours. */
const MAX_BYTES = 4096;

const json = (body: LinkAgainAnswer["body"], status: number) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

/**
 * POST /my/link-again (E04-REQ-19, AD-E4-2): "Email me my link again", a JSON
 * body `{email, website}` (`website` is the honeypot). Same-origin only (403);
 * a declared length is required (411), 413 past 4 KB. Answers 200 with the same message whether or not the email
 * is known, limited or a bot's; 400 for an address that isn't one. Nothing
 * here logs the address (E04-REQ-40).
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Ask from the link page.");
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return fail(411, "length_required", "Send the form with its size.");
  if (Number(lengthHeader) > MAX_BYTES) return fail(413, "too_large", "Send just your email address.");
  let body: unknown;
  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > MAX_BYTES) return fail(413, "too_large", "Send just your email address.");
    body = JSON.parse(text);
  } catch {
    return fail(400, "invalid_input", "Check the form and try again.");
  }
  const field = (key: string) => {
    const value = (body as Record<string, unknown> | null)?.[key];
    return typeof value === "string" ? value : "";
  };
  try {
    const answer = await requestLinkAgain({ email: field("email"), honeypot: field("website"), ip: request.headers.get("cf-connecting-ip")?.trim() || null });
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("applicant_link.request_failed", errorFields(error));
    return fail(500, "failed", "We couldn't send your link. Try again in a few minutes.");
  }
}

/** A GET answers 404 like no route at all. */
export async function GET(): Promise<Response> {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
