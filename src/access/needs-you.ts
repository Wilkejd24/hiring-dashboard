import { lastContactByApplicationTx, type LastContact } from "@/src/comms/contacts";
import { bouncedApplicationsTx } from "@/src/comms/delivery";
import { heldMessageApplicationsTx, notForwardedTx, unopenedReplyApplicationsTx } from "@/src/comms/inbound";
import { needsDecisionTx } from "@/src/comms/decisions";
import { listApplicationsByRoleTx, type ApplicationListItem } from "@/src/hiring/candidates";
import { votesByApplicationTx } from "@/src/hiring/committee";
import type { CurrentVotes } from "@/src/hiring/model";
import { needsYouFactsTx, needsYouReasons, notesToWriteTx, interviewsThisWeekTx, jobPostsNeedsYouTx, onboardingNeedsYouTx, type InterviewThisWeek, type JobPostReminder, type NeedsYouReason, type NoteToWrite, type OnboardingNeedsYou } from "@/src/hiring/needs-you";
import { churchDate, CHURCH_TIME_ZONE } from "@/src/core/church-date";
import { withinBusinessDays } from "@/src/comms/business-days";
import { offerFactsTx, PICK_BUSINESS_DAYS } from "@/src/hiring/interview-offers";
import { listRolesTx } from "@/src/hiring/roles";
import type { Tx } from "@/src/platform/db";
import { can } from "@/src/identity/permissions";
import { canSee, roleScopeTx } from "./role-limit";
import { withAccess, type Actor } from "./index";

/**
 * Needs you through the data access layer (story 7.5, E07-REQ-67). The role
 * page reads this inside its own `role.viewed` access event, which records
 * counts only. Archived applications are never passed in (E07-REQ-65).
 */

export type { NeedsYouReason };

/**
 * The reasons of each listed application, by application id; applications with none are left out. `roleId` is the
 * role of the applications, or every role they come from (Needs you reads all its roles at once: fewer round trips).
 */
export async function needsYouReasonsTx(
  tx: Tx,
  roleId: string | readonly string[],
  applications: ApplicationListItem[],
  lastContact: ReadonlyMap<string, LastContact>,
  votes: ReadonlyMap<string, CurrentVotes>,
  now: Date,
): Promise<Map<string, NeedsYouReason[]>> {
  const facts = await needsYouFactsTx(tx, roleId, applications.map((a) => a.id));
  const toTell = new Set((await needsDecisionTx(tx, roleId, now)).map((r) => r.applicationId));
  const bounced = await bouncedApplicationsTx(tx, applications.map((a) => a.id));
  const offers = await offerFactsTx(tx, applications.map((a) => a.id));
  const held = await heldMessageApplicationsTx(tx, applications.map((a) => a.id));
  const replied = await unopenedReplyApplicationsTx(tx, applications.map((a) => a.id));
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

/** One person who needs the hiring manager, with their reasons (never ordered by rating, E07-REQ-66). */
export type NeedsYouRow = {
  applicationId: string;
  name: string;
  reasons: NeedsYouReason[];
  /** The first reason's action and its words (E07-REQ-78). */
  action: { kind: NeedsYouReason["action"]; label: string };
};

export type NeedsYouGroup = {
  roleId: string;
  title: string;
  status: string;
  activeCount: number;
  /** People who need the user; for a Filled or Closed role, the number not told. */
  needCount: number;
  /** An open role's people, newest added first. Empty for a Filled or Closed role. */
  rows: NeedsYouRow[];
  /** E07-REQ-80: a Filled or Closed role's one "N not told" row. */
  notTold: number;
};

/** `onboarding`: story 8.7 (E08-REQ-47, 48), the hires whose onboarding is not Ready. `total` counts the groups' people and the onboarding rows with a task of the user's own due. */
export type NeedsYouScreen = {
  groups: NeedsYouGroup[];
  openRoles: { id: string; title: string }[];
  total: number;
  onboarding: OnboardingNeedsYou[];
  /** Story 13.4 (E13-REQ-35): job posts to take down or ending soon; empty without `role.manage`. Not part of `total`. */
  jobPosts: JobPostReminder[];
  /** Epic 16, story 3: emails to the dashboard's address that were not passed on to the normal mailbox lately. */
  notForwarded: number;
};

const ACTION_LABEL: Record<NeedsYouReason["action"], string> = {
  profile: "Open profile",
  activity: "Open messages",
  message: "Send message",
  overview: "Open answers",
  move: "Move",
  batch: "Send decision message",
};

/**
 * Story 7.6 (E07-REQ-76..82): every role with people who need the hiring
 * manager. Needs `candidate.manage`. Event `needs_you.listed` with counts only.
 */
export async function listNeedsYou(actor: Actor | null, now: Date = new Date()): Promise<NeedsYouScreen> {
  return withAccess(
    actor,
    {
      permission: "candidate.manage",
      action: "needs_you.listed",
      record: { type: "role" },
      details: (r) => ({ roleCount: r.groups.length, count: r.total, onboardingCount: r.onboarding.length, jobPostCount: r.jobPosts.length }),
    },
    async (tx, a) => {
      const scope = await roleScopeTx(tx, a);
      const roles = (await listRolesTx(tx)).filter((r) => r.status !== "draft" && canSee(scope, r.id));
      // Every role's applications, contacts, votes and reasons read at once (a handful of queries, not a set per role).
      const roleIds = roles.map((r) => r.id);
      const applicationsByRole = await listApplicationsByRoleTx(tx, roleIds);
      const allApplications = [...applicationsByRole.values()].flat();
      const lastContact = await lastContactByApplicationTx(tx, allApplications.map((a) => a.id), now);
      const votes = await votesByApplicationTx(tx, roleIds);
      const reasons = await needsYouReasonsTx(tx, roleIds, allApplications, lastContact, votes, now);
      const groups: NeedsYouGroup[] = [];
      for (const role of roles) {
        const applications = applicationsByRole.get(role.id) ?? [];
        const ended = role.status === "filled" || role.status === "closed";
        const withReasons = applications.filter((a) => reasons.has(a.id));
        if (withReasons.length === 0) continue;
        // A Filled or Closed role keeps its one "not told" row; a held message or an unopened reply still names the person.
        const reasonsOf = (id: string) => (ended ? reasons.get(id)!.filter((r) => r.key === "message_held" || r.key === "new_reply") : reasons.get(id)!);
        const notTold = ended ? withReasons.filter((a) => reasons.get(a.id)!.some((r) => r.key === "not_told")).length : 0;
        const rows = withReasons
          .filter((a) => reasonsOf(a.id).length > 0)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((a) => {
            const rs = reasonsOf(a.id);
            const first = rs[0];
            const label =
              first.key === "vote_waiting" ? (votes.get(a.id)?.consistory?.outcome === "approved" ? "Record hire" : "Move to Consistory vote") : ACTION_LABEL[first.action];
            return { applicationId: a.id, name: a.name, reasons: rs, action: { kind: first.action, label } };
          });
        const needCount = ended ? withReasons.filter((a) => reasonsOf(a.id).length > 0 || reasons.get(a.id)!.some((r) => r.key === "not_told")).length : rows.length;
        if (needCount > 0) groups.push({ roleId: role.id, title: role.title, status: role.status, activeCount: role.activeCount, needCount, rows, notTold });
      }
      const onboarding = (await onboardingNeedsYouTx(tx, a.userId, churchDate(now))).filter((o) => canSee(scope, o.roleId, o.applicationId));
      const jobPosts = (can(a.appRole, "role.manage") ? await jobPostsNeedsYouTx(tx, churchDate(now)) : []).filter((p) => canSee(scope, p.roleId));
      const notForwarded = await notForwardedTx(tx, now);
      return {
        notForwarded,
        groups,
        openRoles: roles.filter((r) => r.status === "open" || r.status === "on_hold").map((r) => ({ id: r.id, title: r.title })),
        total: groups.reduce((n, g) => n + g.needCount, 0) + onboarding.filter((o) => o.mine > 0).length,
        onboarding,
        jobPosts,
      };
    },
  );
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
      const week = await interviewsThisWeekTx(tx, a.userId, can(a.appRole, "candidate.manage"), now);
      return week.filter((i) => canSee(scope, i.roleId, i.applicationId));
    },
  );
}
