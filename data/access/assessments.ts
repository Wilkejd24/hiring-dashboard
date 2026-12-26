import { fail, ok, type ActionResult } from "@/data/core/result";
import { correctResultTx, recordResultsTx } from "@/data/hiring/assessment-results";
import { checkAssessments } from "@/data/hiring/assessment-form";
import { isAssessmentKey, type AssessmentKey } from "@/data/hiring/assessments";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { HiringInputError } from "@/data/hiring/errors";
import * as schema from "@/data/hiring/schema";
import { eq } from "drizzle-orm";
import { APPLICATION_NOT_FOUND } from "./candidates";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";

/**
 * Assessment results recorded by staff (E04-REQ-35, 37, 39, AD-E4-9). Recording
 * or correcting needs `candidate_step.manage` (hiring manager, admin);
 * interviewers read results on the profile through `candidate.view`. The
 * applicant's own results come in through the public form
 * (`data/access/public.ts`) and the assessments step (`data/access/steps.ts`,
 * the applicant gate). Audit details hold ids, enum values and counts only:
 * never a result, a note or a file name (AD-15, E04-REQ-40).
 */

export const NOTHING_TO_RECORD = "Fill in the result or add notes.";

export type RecordedAssessment = { applicationId: string; roleId: string; resultId: string; assessment: AssessmentKey; supersededCount: number };

/**
 * E04-REQ-35: records (or corrects) one assessment result on the profile:
 * `fields` are the dialog's `a_<key>_<field>` values. Record: a live result
 * of the same assessment (for "Other", the same name) is superseded, never
 * edited. Correct (`corrects`, the id of the live result corrected): that
 * row is superseded, whatever the new "Other" name, and its file carries
 * over; an id that is not a live result of this application is refused.
 * History `assessment_recorded`; event `assessment.recorded` with the
 * assessment key and counts.
 */
export async function recordAssessment(
  actor: Actor | null,
  applicationId: string,
  input: { assessment: unknown; fields: Record<string, string>; corrects?: string | null },
): Promise<ActionResult<RecordedAssessment>> {
  const refused = await permissionFirst<RecordedAssessment>(actor, "candidate_step.manage", "assessment.recorded", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  if (!isAssessmentKey(input.assessment)) return fail("invalid_input", "Choose an assessment.");
  const checked = checkAssessments(input.fields ?? {}, new Set(), input.assessment);
  if (!checked.ok) return fail("invalid_input", "Check the highlighted fields.", checked.fields);
  const [result] = checked.results;
  if (!result) return fail("invalid_input", NOTHING_TO_RECORD);
  const corrects = input.corrects ?? null;
  if (corrects !== null && !applicationIdSchema.safeParse(corrects).success) return fail("not_live", "This result was changed since you opened it. Reload the page.");
  try {
    const recorded = await withAccess<RecordedAssessment | null>(
      actor,
      {
        permission: "candidate_step.manage",
        action: "assessment.recorded",
        record: { type: "application", id: applicationId },
        details: (r) => ({ applicationId: r.applicationId, roleId: r.roleId, resultId: r.resultId, assessment: r.assessment, source: "staff", supersededCount: r.supersededCount }),
      },
      async (tx, a) => {
        const [app] = await tx
          .select({ id: schema.application.id, roleId: schema.application.roleId })
          .from(schema.application)
          .where(eq(schema.application.id, applicationId))
          .for("update");
        if (!app) return null;
        const [done] = corrects
          ? [await correctResultTx(tx, app.id, corrects, result, a.userId)]
          : await recordResultsTx(tx, app.id, [{ ...result, documentId: null }], "staff", a.userId);
        if (!done) throw new HiringInputError("invalid_input", NOTHING_TO_RECORD);
        return { applicationId: app.id, roleId: app.roleId, resultId: done.resultId, assessment: done.assessment, supersededCount: done.supersededCount };
      },
    );
    return recorded ? ok(recorded) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}
