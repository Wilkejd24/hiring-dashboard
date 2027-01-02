import { bouncedApplicationsTx } from "@/data/comms/delivery";
import { failedMessageApplicationsTx } from "@/data/comms/failed";
import { heldMessageApplicationsTx, unopenedReplyApplicationsTx } from "@/data/comms/inbound";
import { needsDecisionTx } from "@/data/comms/decisions";
import { applicationIdSchema } from "@/data/hiring/candidates";
import type { ApplicationOutcome, ApplicationRating } from "@/data/hiring/model";
import type { CurrentVotes } from "@/data/hiring/vote-model";
import { needsYouFactsTx } from "@/data/hiring/needs-you-facts";
import { needsYouReasons, type NeedsYouReason } from "@/data/hiring/needs-you";
import { getDb } from "@/data/platform/db";
import { assertAccess, type Actor } from "./index";

/**
 * Story 11 (E07-REQ-32): the Needs-you reasons of one application, for the
 * profile header. The same rules as the role page (`needsYouReasons`), read
 * through the access layer: it checks `candidate.view` and records no event of
 * its own, because the profile's `application.viewed` covers the view (INV-9).
 * An archived application has no reasons (E07-REQ-65). Read only; the rating is
 * used only to say whether one was given (E07-REQ-66).
 */
export async function getApplicationNeedsYou(
  actor: Actor | null,
  applicationId: string,
  roleId: string,
  application: {
    archived: boolean;
    outcome: ApplicationOutcome | null;
    rating: ApplicationRating | null;
    noContact: boolean;
    votes: CurrentVotes;
  },
  now: Date = new Date(),
): Promise<NeedsYouReason[]> {
  await assertAccess(actor, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } });
  if (application.archived || !applicationIdSchema.safeParse(applicationId).success) return [];
  return getDb().transaction(async (tx) => {
    const facts = (await needsYouFactsTx(tx, roleId, [applicationId])).get(applicationId);
    if (!facts) return [];
    const toTell = new Set((await needsDecisionTx(tx, roleId, now)).map((r) => r.applicationId));
    return needsYouReasons({
      ...facts,
      outcome: application.outcome,
      rating: application.rating,
      noContact: application.noContact,
      votes: application.votes,
      notTold: toTell.has(applicationId),
      bounced: (await bouncedApplicationsTx(tx, [applicationId])).has(applicationId),
      messageFailed: (await failedMessageApplicationsTx(tx, [applicationId], now)).has(applicationId),
      messageHeld: (await heldMessageApplicationsTx(tx, [applicationId])).has(applicationId),
      newReply: (await unopenedReplyApplicationsTx(tx, [applicationId])).has(applicationId),
    });
  });
}
