/**
 * Story 15.1: the application form moved to its own page and posts to
 * `/jobs/<id>/apply/send`; `/jobs/<id>/apply` is now that page. A tab opened
 * before the change still runs the old form, which posts to `/jobs/<id>/apply`
 * and shows the `error.message` of a JSON answer. This answers that post with
 * a message that tells the applicant to reload, instead of a page they can't
 * read. Nothing is parsed or stored.
 */
export const FORM_MOVED_MESSAGE = "This form has changed. Reload the page, fill it in again and send it.";

const OLD_APPLY_POST = /^\/jobs\/[^/]+\/apply\/?$/;

export function movedApplyPost(request: Request): Response | null {
  if (request.method !== "POST") return null;
  if (!OLD_APPLY_POST.test(new URL(request.url).pathname)) return null;
  return new Response(JSON.stringify({ ok: false, error: { code: "form_changed", message: FORM_MOVED_MESSAGE } }), {
    status: 409,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}
