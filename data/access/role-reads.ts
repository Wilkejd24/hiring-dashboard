// Reads of roles: the roles home, one role with its applications and the job page preview.

import { can } from "@/data/identity/permissions";
import { lastContactByApplicationTx, staleCountByRoleTx, type LastContact } from "@/data/comms/contacts";
import { decisionReadoutTx, type DecisionReadout } from "@/data/comms/decisions";
import { listApplicationsWithArchivedTx, type ApplicationListItem } from "@/data/hiring/application-list";
import { votesByApplicationTx } from "@/data/hiring/committee-votes";
import { documentCountsTx, resumeHoldersTx } from "@/data/hiring/documents";
import { getRoleTx, type RoleDetail } from "@/data/hiring/roles";
import { listRolesTx, type RoleListItem as HiringRoleListItem } from "@/data/hiring/role-list";
import { listingSuggestionsTx } from "@/data/hiring/role-edit";
import { getRoleTeamTx, listStaffTx, type RoleTeam } from "@/data/hiring/role-team";
import { previewRoleTx, type PublicRoleDetail } from "@/data/hiring/public-roles";
import type { CurrentVotes } from "@/data/hiring/vote-model";
import type { RoleStatus } from "@/data/hiring/model";
import { stepCountsTx } from "@/data/hiring/step-views";
import { needsYouReasonsTx, type NeedsYouReason } from "./needs-you";
import { withAccess, type Actor, type Tx, type UserActor } from "./index";
import type { ReadTogether } from "@/data/platform/db";
import { getDb } from "@/data/platform/db";
import { canSee, isRecordAllowed, roleScopeTx } from "./role-limit";

/** A role on the roles home, with E05-REQ-27's count of applications waiting 14+ days (0 unless Open or On Hold). */
export type RoleListItem = HiringRoleListItem & { noContactCount: number };

/**
 * Every role, for the roles home, each with its count of applications flagged
 * for no contact (E05-REQ-27, AD-28: computed on read). Event `role.listed` with the count.
 */
export async function listRoles(actor: Actor | null, now: Date = new Date()): Promise<RoleListItem[]> {
  return withAccess(
    actor,
    { permission: "candidate.view", action: "role.listed", record: { type: "role" }, details: (r) => ({ count: r.length }) },
    async (tx, viewer) => {
      const scope = await roleScopeTx(tx, viewer);
      const roles = (await listRolesTx(tx)).filter((r) => canSee(scope, r.id));
      const stale = await staleCountByRoleTx(tx, now);
      return roles.map((r) => ({ ...r, noContactCount: stale.get(r.id) ?? 0 }));
    },
  );
}

export type RolePage = {
  role: RoleDetail;
  applications: ApplicationListItem[];
  /** E02-REQ-61: documents not removed, by application id; absent means 0. */
  documentCounts: Record<string, number>;
  /** E04-REQ-36: completed, total and sent-not-done steps by application id; absent means the application's version has no steps. */
  stepCounts: Record<string, { completed: number; total: number; sent: number }>;
  /** E05-REQ-24..26: last contact and the no-contact flag, by application id. */
  lastContact: Record<string, LastContact>;
  /** E03-REQ-48: the current committee and consistory votes, by application id; absent means none. */
  votes: Record<string, CurrentVotes>;
  /** OKR-2, E05-REQ-33: decided, told and told within 5 business days; null unless the role is Filled or Closed. */
  decisionReadout: DecisionReadout | null;
  /** Story 7.5 (E07-REQ-59..68): why each listed application needs the hiring manager, by application id; absent means no reason. */
  needsYou: Record<string, NeedsYouReason[]>;
  /** Story 7.7 (E07-REQ-83, 87): applications that still need a decision message, on any role. */
  decisionWaiting: number;
  /**
   * Story 6.11 (E06-REQ-29): the role's archived applications for the Archived
   * filter; empty unless the viewer has `candidate.archive`. `applications`
   * never holds them (E06-REQ-28).
   */
  archivedApplications: ApplicationListItem[];
  /** E11-REQ-05: department and location values already used on roles, for the Application step's suggestions. */
  listingSuggestions: { departments: string[]; locations: string[] };
  /** Epic 16 story 2: the hiring lead, team and limit. */
  team: RoleTeam;
  /** Every active staff account, for the team pickers; empty without `role.manage`. */
  staff: { userId: string; name: string }[];
  /** Story 17.3: applications with a resume, for the list's "View resume". */
  resumeHolders: string[];
};

/** What the candidate list is built from (and the profile's Previous and Next): a `RolePage` without the role page's own extras. */
export type RoleListPage = Omit<RolePage, "decisionReadout" | "listingSuggestions" | "team" | "staff" | "resumeHolders">;

/** The role read `getRole` and `getRoleList` share. */
async function roleListTx(tx: Tx, viewer: UserActor, roleId: string, now: Date, read: ReadTogether): Promise<RoleListPage | null> {
  const role = await getRoleTx(tx, roleId);
  if (!role) return null;
  const [{ applications, archivedApplications }, votes, documentCounts, stepCounts] = await read(
    (on) => listApplicationsWithArchivedTx(on, roleId, { archived: can(viewer, "candidate.archive") }),
    (on) => votesByApplicationTx(on, roleId),
    (on) => documentCountsTx(on, roleId),
    (on) => stepCountsTx(on, roleId),
  );
  const lastContact = await lastContactByApplicationTx(tx, [...applications, ...archivedApplications].map((a) => a.id), now);
  const needsYou = await needsYouReasonsTx(tx, roleId, applications, lastContact, votes, now, undefined, read);
  return {
    role,
    applications,
    documentCounts,
    stepCounts,
    lastContact: Object.fromEntries(lastContact),
    votes: Object.fromEntries(votes),
    needsYou: Object.fromEntries(needsYou),
    decisionWaiting: [...needsYou.values()].filter((rs) => rs.some((r) => r.key === "not_told")).length,
    archivedApplications,
  };
}

/** `role.viewed`, for both reads of a role. */
function roleViewed(roleId: string) {
  return {
    permission: "candidate.view",
    action: "role.viewed",
    record: { type: "role", id: roleId },
    details: (r: RoleListPage) => ({
      status: r.role.status,
      setupVersionId: r.role.currentVersion.id,
      setupVersion: r.role.currentVersion.version,
      applicationCount: r.applications.length,
      archivedCount: r.archivedApplications.length,
      needsYouCount: Object.keys(r.needsYou).length,
    }),
  } as const;
}

/**
 * The same view as `getRole` (same permission, same `role.viewed` event) without the reads only the role's own pages
 * show: the team, the staff pickers, the listing suggestions and the decision readout. The candidate profile uses it.
 */
export async function getRoleList(actor: Actor | null, roleId: string, now: Date = new Date()): Promise<RoleListPage | null> {
  return withAccess<RoleListPage | null>(actor, roleViewed(roleId), (tx, viewer, read) => roleListTx(tx, viewer, roleId, now, read));
}

/**
 * `getRoleList` read beside the check that decides whether it is wanted (perf: the candidate profile, so Previous/Next
 * does not wait for the profile's own reads). Not wanted: null, and no event of either kind. A viewer who may not see
 * the role is refused (and recorded) only once it is wanted, as `getRoleList` would have been.
 */
export async function getRoleListBeside(actor: Actor | null, roleId: string, wanted: Promise<boolean>, now: Date = new Date()): Promise<RoleListPage | null> {
  const request = roleViewed(roleId);
  const allowed = actor?.kind === "user" && can(actor, request.permission) && (await isRecordAllowed(getDb(), actor, request));
  if (!allowed) return (await wanted) ? getRoleList(actor, roleId, now) : null;
  return withAccess<RoleListPage | null>(actor, request, async (tx, viewer, read) => {
    const list = await roleListTx(tx, viewer, roleId, now, read);
    return (await wanted) ? list : null;
  });
}

/**
 * One role with its current setup version and its applications, or null when
 * unknown (no event then). Event `role.viewed`.
 */
export async function getRole(actor: Actor | null, roleId: string, now: Date = new Date()): Promise<RolePage | null> {
  return withAccess<RolePage | null>(actor, roleViewed(roleId), async (tx, viewer, read) => {
    const list = await roleListTx(tx, viewer, roleId, now, read);
    if (!list) return null;
    const ended = list.role.status === "filled" || list.role.status === "closed";
    const manages = can(viewer, "role.manage");
    const [decisionReadout, listingSuggestions, team, staff, resumeHolders] = await read(
      (on) => (ended ? decisionReadoutTx(on, roleId, now) : null),
      (on) => (manages ? listingSuggestionsTx(on) : { departments: [], locations: [] }),
      (on) => getRoleTeamTx(on, roleId),
      (on) => (manages ? listStaffTx(on) : []),
      (on) => resumeHoldersTx(on, roleId),
    );
    return { ...list, decisionReadout, listingSuggestions, team: team!, staff, resumeHolders };
  });
}

/**
 * E12-REQ-06: the role as applicants would see its job page, for staff, in any
 * status (Draft included). Needs `candidate.view`, the same as opening the
 * role, and writes one `role.viewed` event (details: status, preview). Null
 * when the role is unknown (no event).
 */
export async function getRolePreview(actor: Actor | null, roleId: string): Promise<(PublicRoleDetail & { status: RoleStatus; listed: boolean }) | null> {
  return withAccess<(PublicRoleDetail & { status: RoleStatus; listed: boolean }) | null>(
    actor,
    {
      permission: "candidate.view",
      action: "role.viewed",
      record: { type: "role", id: roleId },
      details: (r) => ({ status: r!.status, preview: true }),
    },
    (tx) => previewRoleTx(tx, roleId),
  );
}
