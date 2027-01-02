import { lastContactByApplicationTx, type LastContact } from "@/data/comms/contacts";
import { inTurn, type ReadTogether } from "@/data/platform/db";
import { bouncedApplicationsTx } from "@/data/comms/delivery";
import { failedMessageApplicationsTx } from "@/data/comms/failed";
import { heldMessageApplicationsTx, notForwardedTx, unopenedReplyApplicationsTx } from "@/data/comms/inbound";
import { needsDecisionTx, type DecisionRecipient } from "@/data/comms/decisions";
import { listApplicationsByRoleTx, type ApplicationListItem } from "@/data/hiring/application-list";
import { votesByApplicationTx } from "@/data/hiring/committee-votes";
import type { CurrentVotes } from "@/data/hiring/vote-model";
import { needsYouFactsTx, type HiringFacts } from "@/data/hiring/needs-you-facts";
import { needsYouReasons, type NeedsYouReason } from "@/data/hiring/needs-you";
import { notesToWriteTx, type NoteToWrite } from "@/data/hiring/notes-to-write";
import { interviewsThisWeekTx, type InterviewThisWeek } from "@/data/hiring/interviews-this-week";
import { jobPostsNeedsYouTx, type JobPostReminder } from "@/data/hiring/job-post-reminders";
import { onboardingNeedsYouTx, type OnboardingNeedsYou } from "@/data/hiring/onboarding-needs-you";
import { churchDate, CHURCH_TIME_ZONE } from "@/data/core/church-date";
import { withinBusinessDays } from "@/data/comms/business-days";
import { offerFactsTx, PICK_BUSINESS_DAYS } from "@/data/hiring/interview-offers";
import { listRolesTx } from "@/data/hiring/role-list";
import type { Tx } from "@/data/platform/db";
import { can } from "@/data/identity/permissions";
import { canSee, roleScopeTx } from "./role-limit";
import { withAccess, type Actor } from "./index";

/**
 * Needs you through the data access layer (story 7.5, E07-REQ-67). The role
 * page reads this inside its own `role.viewed` access event, which records
 * counts only. Archived applications are never passed in (E07-REQ-65).
 */

export type { NeedsYouReason };

export type NeedsYouCollected = { facts?: Map<string, HiringFacts>; decisions?: Map<string, DecisionRecipient> };

/**
 * The reasons of each listed application, by application id; applications with none are left out. `roleId` is the
 * role of the applications, or every role they come from (Needs you reads all its roles at once: fewer round trips).
 */
export async function needsYouReasonsTx(
  tx: Tx,
  roleId: string | readonly string[],
  applications: Pick<ApplicationListItem, "id" | "outcome" | "rating">[],
  lastContact: ReadonlyMap<string, LastContact>,
  votes: ReadonlyMap<string, CurrentVotes>,
  now: Date,
  /** Today also reads the facts behind the reasons, so it asks for them here rather than reading twice. */
  collect?: NeedsYouCollected,
  read: ReadTogether = inTurn(tx),
): Promise<Map<string, NeedsYouReason[]>> {
  const ids = applications.map((a) => a.id);
  const [facts, decisions, bounced, offers, held, replied, failed] = await read(
    (on) => needsYouFactsTx(on, roleId, ids),
    (on) => needsDecisionTx(on, roleId, now),
    (on) => bouncedApplicationsTx(on, ids),
    (on) => offerFactsTx(on, ids),
    (on) => heldMessageApplicationsTx(on, ids),
    (on) => unopenedReplyApplicationsTx(on, ids),
    (on) => failedMessageApplicationsTx(on, ids, now),
  );
  const toTell = new Set(decisions.map((r) => r.applicationId));
  if (collect) Object.assign(collect, { facts, decisions: new Map(decisions.map((d) => [d.applicationId, d])) });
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
      bounced: bounced.has(a.id),
      messageHeld: held.has(a.id),
      messageFailed: failed.has(a.id),
      newReply: replied.has(a.id),
      // E14-REQ-45: offered times nobody picked within 2 business days; times that don't work.
      timeNotPicked: (() => {
        const since = offers.get(a.id)?.unpickedSince;
        return since ? !withinBusinessDays(since, now, PICK_BUSINESS_DAYS, CHURCH_TIME_ZONE) : false;
      })(),
      timesDontWork: offers.get(a.id)?.noneWork ?? false,
      timeRequested: offers.get(a.id)?.requested ?? false,
    });
    if (reasons.length > 0) result.set(a.id, reasons);
  }
  return result;
}

/**
 * Story 7.18 (E07-REQ-92, 93): the applications the user still owes a note on.
 * Needs `candidate.view`; event `notes_to_write.listed` with the count only.
 */
export async function listNotesToWrite(actor: Actor | null, now: Date = new Date()): Promise<NoteToWrite[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "notes_to_write.listed", record: { type: "role" }, details: (r) => ({ count: r.length }) },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      return (await notesToWriteTx(tx, a.userId, now)).filter((n) => canSee(scope, n.roleId, n.applicationId));
    },
  );
}

/**
 * Story 14.4 (E14-REQ-30): the interviews of the coming week. Needs `candidate.view`; a user with
 * `candidate.manage` sees all, anyone else only the interviews they are on (INV-1). Event
 * `interviews_this_week.listed` with the count only.
 */
export async function listInterviewsThisWeek(actor: Actor | null, now: Date = new Date()): Promise<InterviewThisWeek[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "interviews_this_week.listed", record: { type: "role" }, details: (r) => ({ count: r.length }) },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      const week = await interviewsThisWeekTx(tx, a.userId, can(a, "candidate.manage"), now);
      return week.filter((i) => canSee(scope, i.roleId, i.applicationId));
    },
  );
}
