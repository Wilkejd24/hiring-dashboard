import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { message, loggedContact, messageReply } from "@/data/comms/schema";
import { NotPermittedError } from "@/data/core/errors";
import { person, user } from "@/data/core/schema";
import * as s from "@/data/hiring/schema";
import { can, type Access, type Permission } from "@/data/identity/permissions";
import { whoCan } from "@/data/identity/who-can";
import type { DbOrTx } from "@/data/core/audit";

/**
 * Epic 16 story 2: who may see a limited role. This is the one place the rule
 * lives. A role with `limited_to_team` is seen only by its hiring lead, its
 * team and admins. A person invited to interview a candidate in it may also
 * see that candidate (and write their own note), but nothing else of the role.
 * App-role permissions (data/identity/permissions.ts) still decide what anyone
 * may do; this only narrows.
 *
 * Record reads and writes are checked by `withAccess` and `assertAccess`
 * (./index); list reads filter with `roleScopeTx`.
 */

export const LIMITED_RULE = "limited_role";
/** Names no role and no candidate. */
export const LIMITED_MESSAGE = "Only this role's hiring team and admins can see that.";

export type Viewer = { userId: string } & Access;

export type RoleScope = {
  /** Limited roles the viewer is not on. Empty for admins. */
  hiddenRoleIds: ReadonlySet<string>;
  /** Applications in those roles the viewer is invited to interview. */
  invitedApplicationIds: ReadonlySet<string>;
};

export const OPEN_SCOPE: RoleScope = { hiddenRoleIds: new Set(), invitedApplicationIds: new Set() };

/** What an invitation to interview allows on that one candidate. */
const INVITEE_PERMISSIONS: ReadonlySet<Permission> = new Set(["candidate.view", "candidate.search", "note.write_own", "onboarding.view"]);
/** Answering one's own interview invitation (only for an interview the viewer is on). */
const INVITEE_ACTIONS: ReadonlySet<string> = new Set(["interview.confirmed", "interview.time_answered"]);

export async function roleScopeTx(db: DbOrTx, viewer: Viewer): Promise<RoleScope> {
  if (can(viewer, "role.view_all")) return OPEN_SCOPE;
  const hidden = await db
    .select({ id: s.role.id })
    .from(s.role)
    .where(
      and(
        eq(s.role.limitedToTeam, true),
        sql`${s.role.hiringLeadId} is distinct from ${viewer.userId}`,
        sql`not exists (select 1 from ${s.roleTeamMember} where ${s.roleTeamMember.roleId} = ${s.role.id} and ${s.roleTeamMember.userId} = ${viewer.userId})`,
      ),
    );
  if (hidden.length === 0) return OPEN_SCOPE;
  const hiddenRoleIds = new Set(hidden.map((r) => r.id));
  const invited = await db
    .selectDistinct({ id: s.interview.applicationId })
    .from(s.interview)
    .innerJoin(s.interviewInterviewer, eq(s.interviewInterviewer.interviewId, s.interview.id))
    .innerJoin(s.application, eq(s.application.id, s.interview.applicationId))
    .where(and(eq(s.interviewInterviewer.userId, viewer.userId), ne(s.interview.status, "cancelled"), inArray(s.application.roleId, [...hiddenRoleIds])));
  return { hiddenRoleIds, invitedApplicationIds: new Set(invited.map((r) => r.id)) };
}

/** Epic 16 story 7: the active staff who may see this role, by name: the same rule as `roleScopeTx`, asked the other way round. */
export async function staffWhoSeeRoleTx(db: DbOrTx, roleId: string): Promise<{ userId: string; name: string }[]> {
  return db
    .select({ userId: user.id, name: user.name })
    .from(user)
    .innerJoin(s.role, eq(s.role.id, roleId))
    .where(
      and(
        eq(user.active, true),
        whoCan("candidate.view"),
        or(
          eq(s.role.limitedToTeam, false),
          whoCan("role.view_all"),
          eq(user.id, s.role.hiringLeadId),
          sql`exists (select 1 from ${s.roleTeamMember} where ${s.roleTeamMember.roleId} = ${s.role.id} and ${s.roleTeamMember.userId} = ${user.id})`,
        ),
      ),
    )
    .orderBy(asc(user.name), asc(user.id));
}

/** Whether the viewer may see this role (no `applicationId`) or this candidate in it. */
export function canSee(scope: RoleScope, roleId: string, applicationId?: string | null): boolean {
  return !scope.hiddenRoleIds.has(roleId) || (applicationId != null && scope.invitedApplicationIds.has(applicationId));
}

type Target = { roleId: string; applicationId: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The application rows behind a record of another type (the join condition picks them). */
function viaApplication(db: DbOrTx) {
  return db.select({ roleId: s.application.roleId, applicationId: s.application.id }).from(s.application).$dynamic();
}

/** Record type → the role (and application) it belongs to. Types not here hold no role's data. */
const TARGETS: Record<string, (db: DbOrTx, id: string) => Promise<Target[]>> = {
  role: async (_db, id) => [{ roleId: id, applicationId: null }],
  application: (db, id) => viaApplication(db).where(eq(s.application.id, id)),
  person: (db, id) => viaApplication(db).where(eq(s.application.personId, id)),
  document: (db, id) =>
    viaApplication(db).innerJoin(s.applicationDocument, eq(s.applicationDocument.applicationId, s.application.id)).where(eq(s.applicationDocument.documentId, id)),
  candidate_writeup: (db, id) => viaApplication(db).where(eq(s.application.id, id)),
  committee_feedback: (db, id) =>
    viaApplication(db).innerJoin(s.committeeFeedback, eq(s.committeeFeedback.applicationId, s.application.id)).where(eq(s.committeeFeedback.id, id)),
  note: (db, id) => viaApplication(db).innerJoin(s.note, eq(s.note.applicationId, s.application.id)).where(eq(s.note.id, id)),
  interview: (db, id) => viaApplication(db).innerJoin(s.interview, eq(s.interview.applicationId, s.application.id)).where(eq(s.interview.id, id)),
  message: (db, id) => viaApplication(db).innerJoin(message, eq(message.applicationId, s.application.id)).where(eq(message.id, id)),
  message_reply: (db, id) => viaApplication(db).innerJoin(messageReply, eq(messageReply.applicationId, s.application.id)).where(eq(messageReply.id, id)),
  logged_contact: (db, id) => viaApplication(db).innerJoin(loggedContact, eq(loggedContact.applicationId, s.application.id)).where(eq(loggedContact.id, id)),
  onboarding_task: (db, id) =>
    viaApplication(db)
      .innerJoin(s.onboarding, eq(s.onboarding.applicationId, s.application.id))
      .innerJoin(s.onboardingTask, eq(s.onboardingTask.onboardingId, s.onboarding.id))
      .where(eq(s.onboardingTask.id, id)),
  share_link: async (db, id) =>
    (await db.select({ roleId: s.shareLink.roleId }).from(s.shareLink).where(eq(s.shareLink.id, id))).map((r) => ({ ...r, applicationId: null })),
  /** The AI-written posting kit and posts; its id is the role id. */
  role_posts: async (_db, id) => [{ roleId: id, applicationId: null }],
  job_board_post: async (db, id) =>
    (await db.select({ roleId: s.jobBoardPost.roleId }).from(s.jobBoardPost).where(eq(s.jobBoardPost.id, id))).map((r) => ({ ...r, applicationId: null })),
  legal_hold: async (db, id) => {
    const [hold] = await db.select({ roleId: s.legalHold.roleId, personId: s.legalHold.personId }).from(s.legalHold).where(eq(s.legalHold.id, id));
    if (!hold) return [];
    if (hold.roleId) return [{ roleId: hold.roleId, applicationId: null }];
    return viaApplication(db).where(eq(s.application.personId, hold.personId!));
  },
};

/** Record types checked against the limit (the rest hold no role's data). */
export const LIMITED_RECORD_TYPES: ReadonlySet<string> = new Set(Object.keys(TARGETS));

/**
 * Actions on a person that reach every application they have (archive, delete,
 * export, hold) need every one to be visible; the rest need one.
 */
const WHOLE_PERSON: ReadonlySet<Permission> = new Set(["candidate.archive", "candidate.delete", "record.manage"]);

export async function isRecordAllowed(
  db: DbOrTx,
  viewer: Viewer,
  request: { permission: Permission; action: string; record: { type: string; id?: unknown } },
): Promise<boolean> {
  const { type, id } = request.record;
  if (can(viewer, "role.view_all") || typeof id !== "string" || !LIMITED_RECORD_TYPES.has(type) || !UUID.test(id)) return true;
  const scope = await roleScopeTx(db, viewer);
  if (scope.hiddenRoleIds.size === 0) return true;
  const targets = await TARGETS[type](db, id);
  if (targets.length === 0) return true;
  // An onboarding task is not part of interviewing, so an invitation never reaches it.
  const invitee =
    type !== "onboarding_task" &&
    (INVITEE_PERMISSIONS.has(request.permission) || (INVITEE_ACTIONS.has(request.action) && type === "interview" && (await isInterviewer(db, id, viewer.userId))));
  const visible = (t: Target) => canSee(scope, t.roleId, invitee ? t.applicationId : null);
  if (type === "person" || type === "legal_hold") return WHOLE_PERSON.has(request.permission) ? targets.every(visible) : targets.some(visible);
  return targets.every(visible);
}

async function isInterviewer(db: DbOrTx, interviewId: string, userId: string): Promise<boolean> {
  const rows = await db
    .select({ id: s.interviewInterviewer.userId })
    .from(s.interviewInterviewer)
    .where(and(eq(s.interviewInterviewer.interviewId, interviewId), eq(s.interviewInterviewer.userId, userId)));
  return rows.length > 0;
}

/**
 * Whether the viewer is on the team for every application this person has. Name,
 * email and phone are shared by all of them, so changing those needs all.
 */
export async function seesAllApplications(db: DbOrTx, viewer: Viewer, personId: string): Promise<boolean> {
  const scope = await roleScopeTx(db, viewer);
  if (scope.hiddenRoleIds.size === 0) return true;
  const apps = await viaApplication(db).where(eq(s.application.personId, personId));
  return apps.every((a) => canSee(scope, a.roleId));
}

/** The addresses among `emails` whose applicant applied only to roles the viewer can't see. */
export async function hiddenEmails(db: DbOrTx, viewer: Viewer, emails: readonly string[]): Promise<Set<string>> {
  const scope = await roleScopeTx(db, viewer);
  const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (scope.hiddenRoleIds.size === 0 || wanted.length === 0) return new Set();
  const apps = await db
    .select({ email: sql<string>`lower(${person.email})`, roleId: s.application.roleId, applicationId: s.application.id })
    .from(s.application)
    .innerJoin(person, eq(person.id, s.application.personId))
    .where(inArray(sql`lower(${person.email})`, wanted));
  const visible = new Set(apps.filter((a) => canSee(scope, a.roleId, a.applicationId)).map((a) => a.email));
  return new Set(apps.map((a) => a.email).filter((e) => !visible.has(e)));
}

/** Whether the applicant with this email address applied only to roles the viewer can't see. */
export async function isEmailHidden(db: DbOrTx, viewer: Viewer, email: string): Promise<boolean> {
  return (await hiddenEmails(db, viewer, [email])).size > 0;
}

/** Refuses the domain-rule way (AD-20): `withAccess` records it and throws `AccessRefusedError`. */
export function limitedRefusal(): NotPermittedError {
  return new NotPermittedError(LIMITED_RULE, LIMITED_MESSAGE);
}
