import { APPLICANT_COOKIE } from "@/data/access/applicant";
import { noneWork } from "@/data/access/interview-none-work";
import { pickTime } from "@/data/access/interview-pick";
import { errorFields } from "@/data/core/log";
import { isSameOrigin } from "@/data/http/same-origin";

export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 4096;

const json = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const fail = (status: number, code: string, message: string) => json({ ok: false, error: { code, message } }, status);

/** The `hd_applicant` cookie's value from the request, or null. */
function tokenOf(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === APPLICANT_COOKIE) return rest.join("=") || null;
  }
  return null;
}

/** A full ISO timestamp with a zone, or null. */
function instantOf(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * POST /my/interview/<interviewId>/pick (E14-REQ-43, 44, INV-8): the candidate picks one of the offered
 * times (`{action: "pick", startsAt, backupStartsAt}`) or says none work (`{action: "none_work", note}`). The application
 * is the one the `hd_applicant` cookie's link opens, never one named in the request: another
 * application's interview id is a 404. Same-origin only (403); 200; 400; 403 when the link no longer
 * works; 404; 409 with `taken`, `passed`, `not_offered`, `need_backup` or `too_many`. Nothing here logs a time, a note or the token.
 */
export async function POST(request: Request, { params }: { params: Promise<{ interviewId: string }> }): Promise<Response> {
  if (!isSameOrigin(request)) return fail(403, "forbidden", "Send this from your application page.");
  const length = request.headers.get("content-length");
  if (length === null || !/^\d+$/.test(length.trim())) return fail(411, "length_required", "Send the form with its size.");
  if (Number(length) > MAX_BODY_BYTES) return fail(413, "too_large", "That is too long.");
  const token = tokenOf(request);
  if (!token) return fail(403, "forbidden", "This link no longer works.");
  const { interviewId } = await params;
  const ip = request.headers.get("cf-connecting-ip")?.trim() || null;

  let body: { action?: unknown; startsAt?: unknown; backupStartsAt?: unknown; note?: unknown };
  try {
    const parsed: unknown = JSON.parse(await request.text());
    body = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return fail(400, "invalid_input", "Check your choice and try again.");
  }
  try {
    if (body.action === "none_work") {
      const answer = await noneWork(token, interviewId, body.note, { ip });
      return json(answer.body, answer.status);
    }
    const startsAt = instantOf(body.startsAt);
    const backup = body.backupStartsAt == null ? null : instantOf(body.backupStartsAt);
    if (body.action !== "pick" || !startsAt || (body.backupStartsAt != null && !backup)) return fail(400, "invalid_input", "Choose a time.");
    const answer = await pickTime(token, interviewId, startsAt, { ip }, backup);
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("interview.pick_failed", errorFields(error));
    return fail(500, "failed", "We couldn't book that time. Try again in a few minutes.");
  }
}

/** A GET answers 404 like no route at all. */
export async function GET(): Promise<Response> {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
