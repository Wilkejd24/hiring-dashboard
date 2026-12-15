import { needsDecisionTx } from "@/src/comms/decisions";
import type { LastContact } from "@/src/comms/contacts";
import type { ApplicationListItem } from "@/src/hiring/candidates";
import type { CurrentVotes } from "@/src/hiring/model";
import { needsYouFactsTx, needsYouReasons, type NeedsYouReason } from "@/src/hiring/needs-you";
import type { Tx } from "@/src/platform/db";

/**
 * Needs you through the data access layer (story 7.5, E07-REQ-67). The role
 * page reads this inside its own `role.viewed` access event, which records
 * counts only. Archived applications are never passed in (E07-REQ-65).
 */

export type { NeedsYouReason };

/** The reasons of each listed application of one role, by application id; applications with none are left out. */
export async function needsYouReasonsTx(
  tx: Tx,
  roleId: string,
  applications: ApplicationListItem[],
  lastContact: ReadonlyMap<string, LastContact>,
  votes: ReadonlyMap<string, CurrentVotes>,
  now: Date,
): Promise<Map<string, NeedsYouReason[]>> {
  const facts = await needsYouFactsTx(tx, roleId, applications.map((a) => a.id));
  const toTell = new Set((await needsDecisionTx(tx, roleId, now)).map((r) => r.applicationId));
  const result = new Map<string, NeedsYouReason[]>();
  for (const a of applications) {
    const f = facts.get(a.id);
    if (!f) continue;
    const reasons = needsYouReasons({
      ...f,
      outcome: a.outcome,
      rating: a.rating,
      noContact: lastContact.get(a.id)?.noContact ?? false,
      votes: votes.get(a.id),
      notTold: toTell.has(a.id),
    });
    if (reasons.length > 0) result.set(a.id, reasons);
  }
  return result;
}
