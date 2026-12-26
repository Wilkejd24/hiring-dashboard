// Edits an applicant's name, email, phone and source.

import { isUniqueViolation, NotPermittedError } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema, candidateSchema, updateApplicantTx } from "@/data/hiring/candidates";
import { getDb } from "@/data/platform/db";
import { withAccess, type Actor } from "./index";
import { isRecordAllowed, LIMITED_RULE, seesAllApplications } from "./role-limit";
import { hiringResult, permissionFirst } from "./roles";
import { invalid, APPLICATION_NOT_FOUND } from "./candidate-refusals";

const ADMIN_EDITS = "Only an admin can change this applicant's name, email or phone.";

export type ApplicantUpdated = { applicationId: string; personId: string; changed: boolean };

/**
 * E02-REQ-51, 52: edits the applicant's name, email address, phone, and this
 * application's source. An email address of another applicant is refused,
 * naming them. Event `applicant.updated` on the person with the changed field
 * names; saving the same values records nothing.
 */
export async function updateApplicant(
  actor: Actor | null,
  applicationId: string,
  input: unknown,
  retried = false,
): Promise<ActionResult<ApplicantUpdated>> {
  const refused = await permissionFirst<ApplicantUpdated>(actor, "candidate.manage", "applicant.updated", {
    type: "application",
    id: applicationId,
  });
  if (refused) return refused;
  const parsed = candidateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);

  try {
    let unchanged: ApplicantUpdated | null = null;
    const result = await withAccess<{ applicationId: string; personId: string; fields: string[] } | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "applicant.updated",
        record: { type: "person", id: (r) => r.personId },
        details: (r) => ({ applicationId: r.applicationId, fields: r.fields }),
      },
      async (tx, a) => {
        const change = await updateApplicantTx(tx, applicationId, parsed.data);
        if (!change) return null;
        // Epic 16 story 2: these are shared with applications the user may not see (the change rolls back).
        if (change.changed && change.fields.some((f) => f !== "source") && !(await seesAllApplications(tx, a, change.personId))) {
          throw new NotPermittedError(LIMITED_RULE, ADMIN_EDITS);
        }
        if (!change.changed) {
          unchanged = { applicationId: change.applicationId, personId: change.personId, changed: false };
          return null;
        }
        return { applicationId: change.applicationId, personId: change.personId, fields: change.fields };
      },
    );
    if (result) return ok({ applicationId: result.applicationId, personId: result.personId, changed: true });
    return unchanged ? ok(unchanged) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    // Another edit took the address at the same moment: ask again for the named refusal.
    if (isUniqueViolation(error) && !retried) return updateApplicant(actor, applicationId, input, true);
    const result = hiringResult<ApplicantUpdated>(error);
    // Epic 16 story 2: the other applicant is named only to someone who may see them.
    const otherId = !result.ok && result.error.code === "email_taken" ? result.error.details?.personId : undefined;
    if (otherId && actor?.kind === "user") {
      const visible = await isRecordAllowed(getDb(), actor, { permission: "candidate.view", action: "applicant.updated", record: { type: "person", id: otherId } });
      if (!visible) {
        const message = "This email address belongs to another applicant.";
        return fail("email_taken", message, { email: message });
      }
    }
    return result;
  }
}
