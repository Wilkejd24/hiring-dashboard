// Adds a candidate by hand.

import * as z from "zod";
import { isUniqueViolation, NotPermittedError } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import {
  addCandidateTx,
  findSamePersonTx,
  type AddedCandidate,
  type SamePerson,
} from "@/data/hiring/candidate-add";
import { candidateSchema } from "@/data/hiring/candidates";
import { roleIdSchema } from "@/data/hiring/roles";
import { withAccess, type Actor } from "./index";
import { canSee, isEmailHidden, LIMITED_RULE, roleScopeTx } from "./role-limit";
import { hiringResult, permissionFirst, ROLE_NOT_FOUND } from "./roles";
import { invalid } from "./candidate-refusals";

/** Epic 16 story 2: both name nobody and no role. */
const ADMIN_ADDS = "Only an admin can add this email address here.";

export type AddCandidateOutcome =
  | { status: "created"; applicationId: string; roleId: string }
  /** E02-UX-76: nothing saved yet; the dialog shows the notice and asks again. */
  | { status: "same_person"; personName: string; otherRoles: string[] }
  /** E02-REQ-40: nothing saved; open the existing application. */
  | { status: "duplicate"; applicationId: string; roleId: string };

const addCandidateSchema = candidateSchema.extend({ confirmSamePerson: z.boolean().default(false) });

/**
 * E02-REQ-10..13, 40, 47: adds a candidate by hand. With an email address that
 * matches an applicant and no `confirmSamePerson`, saves nothing and returns
 * `same_person` (event `applicant.viewed` on that person). Event
 * `application.created` on the new application.
 */
export async function addCandidate(
  actor: Actor | null,
  roleId: string,
  input: unknown,
  retried = false,
): Promise<ActionResult<AddCandidateOutcome>> {
  const refused = await permissionFirst<AddCandidateOutcome>(actor, "candidate.manage", "application.created", { type: "application" });
  if (refused) return refused;
  const parsed = addCandidateSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  // Epic 16 story 2: a limited role takes candidates only from its team, checked before anything about them is read.
  const limited = await permissionFirst<AddCandidateOutcome>(actor, "candidate.manage", "application.created", { type: "role", id: roleId });
  if (limited) return limited;
  const { confirmSamePerson, ...candidate } = parsed.data;

  try {
    if (candidate.email && !confirmSamePerson) {
      const match = await withAccess<SamePerson | null>(
        actor,
        {
          permission: "candidate.manage",
          action: "applicant.viewed",
          record: { type: "person", id: (m) => m.person.id },
          details: (m) => ({
            roleId,
            ...(m.existingApplicationId ? { applicationId: m.existingApplicationId } : {}),
            otherApplicationCount: m.otherRoles.length,
          }),
        },
        async (tx, a) => {
          // Epic 16 story 2: an applicant the user can't see is never shown; the add below refuses.
          if (await isEmailHidden(tx, a, candidate.email!)) return null;
          const found = await findSamePersonTx(tx, roleId, candidate.email!);
          if (!found) return null;
          // Applications in hidden roles are not mentioned.
          const scope = await roleScopeTx(tx, a);
          return { ...found, otherRoles: found.otherRoles.filter((r) => canSee(scope, r.roleId)) };
        },
      );
      if (match?.existingApplicationId) return ok({ status: "duplicate", applicationId: match.existingApplicationId, roleId });
      if (match) return ok({ status: "same_person", personName: match.person.name, otherRoles: match.otherRoles.map((r) => r.title) });
    }

    const added = await withAccess<AddedCandidate | null>(
      actor,
      {
        permission: "candidate.manage",
        action: "application.created",
        record: { type: "application", id: (a) => a.applicationId },
        details: (a) => ({
          roleId: a.roleId,
          personId: a.personId,
          setupVersionId: a.setupVersionId,
          stageId: a.stageId,
          origin: a.origin,
          samePerson: a.samePerson,
        }),
      },
      async (tx, a) => {
        // Linking would show the applicant's name, email and phone to someone outside the hiring team.
        if (candidate.email && (await isEmailHidden(tx, a, candidate.email))) throw new NotPermittedError(LIMITED_RULE, ADMIN_ADDS);
        return addCandidateTx(tx, roleId, candidate, { origin: "added", actorUserId: a.userId, allowSamePerson: confirmSamePerson });
      },
    );
    if (!added) return fail("not_found", ROLE_NOT_FOUND);
    return ok({ status: "created", applicationId: added.applicationId, roleId });
  } catch (error) {
    // Two adds of one email at once: the loser asks again and now finds the person.
    if (isUniqueViolation(error) && !retried) return addCandidate(actor, roleId, { ...candidate, confirmSamePerson: false }, true);
    const result = hiringResult<AddCandidateOutcome>(error);
    if (!result.ok && result.error.code === "duplicate_application" && result.error.details?.applicationId) {
      return ok({ status: "duplicate", applicationId: result.error.details.applicationId, roleId });
    }
    return result;
  }
}
