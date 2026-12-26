// The candidate answers that none of the offered times work.

import { eq } from "drizzle-orm";
import { lockInterviewTx, parseNoneWorkNote } from "@/data/hiring/interview-offers";
import { interview } from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";
import { recordCappedRefusal, withApplicantAccess } from "./applicant";
import { PICK_NOT_OFFERED } from "./interview-pick";
import type { Context } from "./interview-pick-times";

// ---------------------------------------------------------------------------
// None of these work (E14-REQ-44)

export type NoneWorkAnswer =
  | { status: 200; body: { ok: true } }
  | { status: 400; body: { ok: false; error: { code: "invalid_input"; message: string; fields: { note: string } } } }
  | { status: 403; body: { ok: false; error: { code: "forbidden"; message: string } } }
  | { status: 404; body: { ok: false; error: { code: "not_found"; message: string } } }
  | { status: 409; body: { ok: false; error: { code: "not_offered"; message: string } } };

/** E14-REQ-44: "None of these work", with an optional note of at most 500 characters. The interview stays Offered. */
export async function noneWork(token: string, interviewId: string, rawNote: unknown, context: Context): Promise<NoneWorkAnswer> {
  const now = context.now ?? new Date();
  const parsed = parseNoneWorkNote(rawNote);
  if (!parsed.ok) return { status: 400, body: { ok: false, error: { code: "invalid_input", message: parsed.message, fields: { note: parsed.message } } } };
  const state: { notFound: boolean; refused: boolean; repeat: boolean } = { notFound: false, refused: false, repeat: false };
  const result = await withApplicantAccess<{ interviewId: string; hasNote: boolean } | null>(
    token,
    { action: "interview.none_work", details: (r) => ({ interviewId: r.interviewId, hasNote: r.hasNote }) },
    async (tx: Tx, actor) => {
      const row = await lockInterviewTx(tx, actor.applicationId, interviewId);
      if (!row) {
        state.notFound = true;
        return null;
      }
      if (row.status !== "offered") {
        state.refused = true;
        return null;
      }
      // The same answer again changes nothing and is not recorded again (the audit log can't grow from a repeated post).
      if (row.noneWorkAt && (row.noneWorkNote ?? null) === parsed.note) {
        state.repeat = true;
        return null;
      }
      await tx.update(interview).set({ noneWorkAt: now, noneWorkNote: parsed.note, updatedAt: now }).where(eq(interview.id, interviewId));
      return { interviewId, hasNote: parsed.note !== null };
    },
    { ...context, now },
  );
  if (!result.ok) return { status: 403, body: { ok: false, error: { code: "forbidden", message: "This link no longer works." } } };
  if (result.value) return { status: 200, body: { ok: true } };
  if (state.notFound) return { status: 404, body: { ok: false, error: { code: "not_found", message: "Not found" } } };
  if (state.repeat) return { status: 200, body: { ok: true } };
  await recordCappedRefusal(
    context.ip,
    {
      action: "interview.pick_refused",
      recordType: "application",
      recordId: result.actor.applicationId,
      details: { rule: "not_offered", interviewId, applicationId: result.actor.applicationId, linkId: result.actor.linkId, actor: "applicant" },
    },
    now,
  );
  return { status: 409, body: { ok: false, error: { code: "not_offered", message: PICK_NOT_OFFERED } } };
}
