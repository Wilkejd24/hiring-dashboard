// Archives and unarchives a candidate.

import { fail, ok, type ActionResult } from "@/data/core/result";
import { applicationIdSchema } from "@/data/hiring/candidates";
import { archivePersonTx, unarchivePersonTx, type ArchiveChange } from "@/data/hiring/archive";
import { withAccess, type Actor } from "./index";
import { hiringResult, permissionFirst } from "./roles";
import { APPLICATION_NOT_FOUND } from "./candidate-refusals";

export type CandidateArchived = { personId: string; applicationCount: number };

/**
 * Story 6.11 (E06-REQ-28, 31, 33): archives or unarchives the candidate an
 * application belongs to: the person and all their applications. Needs
 * `candidate.archive` (hiring manager, admin); a refusal is recorded. Event
 * `candidate.archived` / `candidate.unarchived` on the person with the
 * application's id and the count of the person's applications only.
 */
async function changeArchive(
  actor: Actor | null,
  applicationId: string,
  action: "candidate.archived" | "candidate.unarchived",
): Promise<ActionResult<CandidateArchived>> {
  const refused = await permissionFirst<CandidateArchived>(actor, "candidate.archive", action, { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  try {
    const change = await withAccess<ArchiveChange | null>(
      actor,
      {
        permission: "candidate.archive",
        action,
        record: { type: "person", id: (c) => c.personId },
        details: (c) => ({ applicationId: c.applicationId, applicationCount: c.applicationIds.length }),
      },
      (tx, a) => (action === "candidate.archived" ? archivePersonTx : unarchivePersonTx)(tx, applicationId, a.userId),
    );
    return change ? ok({ personId: change.personId, applicationCount: change.applicationIds.length }) : fail("not_found", APPLICATION_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** E06-REQ-28: hides the candidate and all their applications from every list until unarchived. */
export function archiveCandidate(actor: Actor | null, applicationId: string): Promise<ActionResult<CandidateArchived>> {
  return changeArchive(actor, applicationId, "candidate.archived");
}

/** E06-REQ-31: shows the candidate everywhere again. */
export function unarchiveCandidate(actor: Actor | null, applicationId: string): Promise<ActionResult<CandidateArchived>> {
  return changeArchive(actor, applicationId, "candidate.unarchived");
}
