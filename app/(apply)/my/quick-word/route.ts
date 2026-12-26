import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { saveQuickWord, type HireTaskAnswer } from "@/data/access/new-hire-tasks";
import { errorFields } from "@/data/core/log";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

const MAX_BYTES = 16_384;

const json = (body: HireTaskAnswer["body"], status: number) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

function tokenOf(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/**
 * POST /my/quick-word (story 20.4): the new hire's answer, JSON `{question, answer}`. The application is the one the
 * `hd_applicant` cookie's link opens, never one named in the request. Same rules as their task submits; nothing here
 * logs the answer or the token.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Send this from your welcome page.");
  const lengthHeader = request.headers.get("content-length");
  if (lengthHeader === null || !/^\d+$/.test(lengthHeader.trim())) return fail(411, "length_required", "Send the form with its size.");
  if (Number(lengthHeader) > MAX_BYTES) return fail(413, "too_large", "That is too long.");
  try {
    let body: unknown;
    try {
      body = JSON.parse(await request.text());
    } catch {
      return fail(400, "invalid_input", "Check what you entered and try again.");
    }
    const answer = await saveQuickWord(tokenOf(request), body, { ip: request.headers.get("cf-connecting-ip")?.trim() || null });
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("quick_word.submit_failed", errorFields(error));
    return fail(500, "failed", "We couldn't send this. Try again in a few minutes.");
  }
}
