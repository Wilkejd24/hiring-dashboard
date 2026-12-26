import { fieldErrors } from "@/src/core/errors";
import * as z from "zod";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { can, type Permission } from "@/src/identity/permissions";
import { lastContactByApplicationTx, staleCountByRoleTx, type LastContact } from "@/src/comms/contacts";
import { decisionReadoutTx, type DecisionReadout } from "@/src/comms/decisions";
import { listTemplatesTx } from "@/src/comms/messages/templates";
import { listApplicationsWithArchivedTx, type ApplicationListItem } from "@/src/hiring/application-list";
import { votesByApplicationTx } from "@/src/hiring/committee-votes";
import { documentCountsTx, resumeHoldersTx } from "@/src/hiring/documents";
import { HiringInputError } from "@/src/hiring/errors";
import { changeRoleStatusTx, type RoleStatusChange } from "@/src/hiring/role-status";
import {
  createRoleTx,
  getRoleTx,
  roleIdSchema,
  type RoleDetail,
  type RoleSummary,
} from "@/src/hiring/roles";
import { deleteDraftRoleTx } from "@/src/hiring/role-delete";
import { listRolesTx, type RoleListItem as HiringRoleListItem } from "@/src/hiring/role-list";
import { roleDetailsSchema, rolePublicSchema, roleStatusChangeSchema } from "@/src/hiring/role-input";
import {
  listingSuggestionsTx,
  updateRolePublicTx,
  updateRoleTx,
} from "@/src/hiring/role-edit";
import {
  saveStagesTx,
  type StagesSave,
  type StageRemovalMove,
} from "@/src/hiring/role-setup";
import { changeStageTx, stageChangeSchema, type StageChangeSave } from "@/src/hiring/stage-changes";
import { getRoleTeamTx, listStaffTx, type RoleTeam } from "@/src/hiring/role-team";
import { previewRoleTx, type PublicRoleDetail } from "@/src/hiring/public-roles";
import type { CurrentVotes } from "@/src/hiring/vote-model"; import type { RoleStatus } from "@/src/hiring/model";
import { setupDefinitionSchema, stageSchema } from "@/src/hiring/setup-definition";
import { stepCountsTx } from "@/src/hiring/step-views";
import { needsYouReasonsTx, type NeedsYouReason } from "./needs-you";
import { scheduleRolePosts } from "./role-posts";
import { AccessRefusedError, assertAccess, withAccess, type Actor, type Tx, type UserActor } from "./index";
import type { ReadTogether } from "@/src/platform/db";
import { getDb } from "@/src/platform/db";
import { canSee, isRecordAllowed, roleScopeTx } from "./role-limit";

/**
 * Roles through the data access layer (E02-REQ-01..09, 41, 46, AD-4).
 * Changes need `role.manage`; reads need `candidate.view` (interviewers too).
 * Audit details hold only ids, enum values and counts (AD-15).
 */

export type { RoleDetail, RoleSummary, ApplicationListItem, LastContact, CurrentVotes, DecisionReadout, NeedsYouReason };

/** A role on the roles home, with E05-REQ-27's count of applications waiting 14+ days (0 unless Open or On Hold). */
export type RoleListItem = HiringRoleListItem & { noContactCount: number };

/** E02-UX-104: the refusal message never mentions the record. */
export const FORBIDDEN_MESSAGE = "Only the hiring manager can do that.";
export const ROLE_NOT_FOUND = "This candidate isn't available."; // E02-UX-101 uses one text for a missing role or application

/**
 * Maps known refusals to results; anything else is a real failure and is thrown.
 * A domain refusal (AD-20) keeps its own message ("You can only edit your own notes.").
 */
export function hiringResult<T>(error: unknown): ActionResult<T> {
  if (error instanceof AccessRefusedError) return fail("forbidden", error.domainMessage ?? FORBIDDEN_MESSAGE);
  if (error instanceof HiringInputError) return fail(error.code, error.message, error.fields, error.details);
  throw error;
}

/**
 * Checks the permission before validating, so a refused attempt is recorded
 * even when its input is also invalid. Null when allowed.
 */
export async function permissionFirst<T>(
  actor: Actor | null,
  permission: Permission,
  action: string,
  record: { type: string; id?: string },
): Promise<ActionResult<T> | null> {
  try {
    await assertAccess(actor, { permission, action, record });
    return null;
  } catch (error) {
    return hiringResult(error);
  }
}

const invalid = <T>(error: Parameters<typeof fieldErrors>[0]) =>
  fail<T>("invalid_input", "Check the highlighted fields.", fieldErrors(error));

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

/** E02-REQ-01, 02, 04: creates a Draft role with the default stages. Event `role.created`. */
export async function createRole(actor: Actor | null, input: unknown): Promise<ActionResult<RoleDetail>> {
  const refused = await permissionFirst<RoleDetail>(actor, "role.manage", "role.created", { type: "role" });
  if (refused) return refused;
  const parsed = roleDetailsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  try {
    const role = await withAccess<RoleDetail>(
      actor,
      {
        permission: "role.manage",
        action: "role.created",
        record: { type: "role", id: (r) => r.id },
        details: (r) => ({
          status: r.status,
          worksWithMinors: r.worksWithMinors,
          setupVersionId: r.currentVersion.id,
          setupVersion: r.currentVersion.version,
          stageCount: r.currentVersion.definition.stages.length,
        }),
      },
      (tx, a) => createRoleTx(tx, a.userId, parsed.data),
    );
    return ok(role);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Role details: title and flags, except on Filled roles. No new setup version.
 * Event `role.updated` with the changed field names. Saving the same values
 * returns the role with no event.
 */
export async function updateRole(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<RoleSummary>> {
  const refused = await permissionFirst<RoleSummary>(actor, "role.manage", "role.updated", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = roleDetailsSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: RoleSummary | null = null;
    const result = await withAccess<{ role: RoleSummary; fields: string[] } | null>(
      actor,
      { permission: "role.manage", action: "role.updated", record: { type: "role", id: roleId }, details: (r) => ({ fields: r.fields }) },
      async (tx) => {
        const change = await updateRoleTx(tx, roleId, parsed.data);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.role;
          return null;
        }
        return { role: change.role, fields: change.fields };
      },
    );
    if (result) {
      // The AI-written posting kit follows the job page, after this response.
      scheduleRolePosts(actor as UserActor, roleId, true);
      return ok(result.role);
    }
    return unchanged ? ok(unchanged) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E04-REQ-01: the role's public description and "Take applications online"
 * (Setup tab, "Online applications"), except on Filled roles. Needs
 * `role.manage`: an interviewer is refused and the refusal recorded
 * (E04-REQ-39). Event `role.updated` with the changed field names only,
 * never the description. Saving the same values records nothing.
 */
export async function updateRolePublic(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<RoleSummary>> {
  const refused = await permissionFirst<RoleSummary>(actor, "role.manage", "role.updated", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = rolePublicSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: RoleSummary | null = null;
    const result = await withAccess<{ role: RoleSummary; fields: string[] } | null>(
      actor,
      {
        permission: "role.manage",
        action: "role.updated",
        record: { type: "role", id: roleId },
        details: (r) => ({ fields: r.fields, takesApplications: r.role.takesApplications }),
      },
      async (tx) => {
        const change = await updateRolePublicTx(tx, roleId, parsed.data);
        if (!change) return null;
        if (!change.changed) {
          unchanged = change.role;
          return null;
        }
        return { role: change.role, fields: change.fields };
      },
    );
    if (result) {
      // The AI-written posting kit follows the job page, after this response.
      scheduleRolePosts(actor as UserActor, roleId, true);
      return ok(result.role);
    }
    return unchanged ? ok(unchanged) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

const stagesEditorSchema = z.object({
  /** The stages the Setup editor started from, to refuse a save over someone else's change. */
  loaded: z.array(stageSchema).optional(),
  removals: z.record(z.uuid(), z.object({ toStageId: z.uuid().optional(), expected: z.number().int().min(0).optional() })).optional(),
});

/** `role.stages_changed` details: versions and counts, and who a removal moved (ids only). */
function stagesChanged(r: { version: { id: string; version: number }; previousVersion: number; stageCount: number; moved: StageRemovalMove[] }) {
  return {
    setupVersionId: r.version.id,
    fromVersion: r.previousVersion,
    toVersion: r.version.version,
    stageCount: r.stageCount,
    ...(r.moved.length > 0 ? { movedCount: r.moved.length, movedApplicationIds: r.moved.map((m) => m.applicationId) } : {}),
  };
}

/**
 * E02-REQ-05, 08, 09: saves the whole stage list. Draft: edits version 1;
 * past Draft: inserts the next version. Event `role.stages_changed`. `editor`
 * holds the stages the editor loaded and where the people in removed stages go.
 */
export async function saveStages(actor: Actor | null, roleId: string, definition: unknown, editor: unknown = {}): Promise<ActionResult<StagesSave>> {
  const refused = await permissionFirst<StagesSave>(actor, "role.manage", "role.stages_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = setupDefinitionSchema.safeParse(definition);
  const extra = stagesEditorSchema.safeParse(editor);
  if (!parsed.success || !extra.success) {
    const message = parsed.error?.issues[0]?.message ?? "Check the stages.";
    return fail("invalid_stages", message, { stages: message });
  }
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: StagesSave | null = null;
    let dropped: string[] = [];
    const result = await withAccess<StagesSave | null>(
      actor,
      { permission: "role.manage", action: "role.stages_changed", record: { type: "role", id: roleId }, details: stagesChanged },
      async (tx, a) => {
        // Story 9.6 (E09-REQ-23): a suggestion naming a retired or unknown template is dropped; the setup still saves.
        const active = new Set((await listTemplatesTx(tx)).map((t) => t.id));
        dropped = parsed.data.stages.filter((s) => s.suggestedTemplateId && !active.has(s.suggestedTemplateId)).map((s) => s.id);
        const stages = parsed.data.stages.map(({ suggestedTemplateId, ...stage }) => (suggestedTemplateId && active.has(suggestedTemplateId) ? { ...stage, suggestedTemplateId } : stage));
        const removals = Object.fromEntries(Object.entries(extra.data.removals ?? {}));
        const save = await saveStagesTx(tx, roleId, a.userId, { ...parsed.data, stages }, { loaded: extra.data.loaded, removals });
        if (save && !save.changed) {
          unchanged = save;
          return null;
        }
        return save;
      },
    );
    // The editor is told which suggestions were dropped, so it never shows them as saved.
    if (result) return ok({ ...result, droppedSuggestions: dropped });
    return unchanged ? ok({ ...(unchanged as StagesSave), droppedSuggestions: dropped }) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/** Story 17.4: one quick change (add, rename, move, remove, undo) from the board or "Edit stages". Event `role.stages_changed`. */
export async function changeStage(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<StageChangeSave>> {
  const refused = await permissionFirst<StageChangeSave>(actor, "role.manage", "role.stages_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = stageChangeSchema.safeParse(input);
  if (!parsed.success) return fail("invalid_stages", parsed.error.issues[0]?.message ?? "Check the stages.");
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    let unchanged: StageChangeSave | null = null;
    const result = await withAccess<StageChangeSave | null>(
      actor,
      { permission: "role.manage", action: "role.stages_changed", record: { type: "role", id: roleId }, details: stagesChanged },
      async (tx, a) => {
        const save = await changeStageTx(tx, roleId, a.userId, parsed.data);
        if (save && !save.changed) {
          unchanged = save;
          return null;
        }
        return save;
      },
    );
    const value = result ?? (unchanged as StageChangeSave | null);
    return value ? ok(value) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * E02-REQ-03, 06, 41, 46, 49: moves the role along the status diagram; Filled
 * and Closed need the emailed-attachment count and, with open applications, the
 * one reason they are declined with. Event `role.status_changed` with, at
 * close-out, `declinedCount` and `declinedApplicationIds` (never the reason).
 */
export async function changeRoleStatus(actor: Actor | null, roleId: string, input: unknown): Promise<ActionResult<RoleStatusChange>> {
  const refused = await permissionFirst<RoleStatusChange>(actor, "role.manage", "role.status_changed", { type: "role", id: roleId });
  if (refused) return refused;
  const parsed = roleStatusChangeSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    const result = await withAccess<RoleStatusChange | null>(
      actor,
      {
        permission: "role.manage",
        action: "role.status_changed",
        record: { type: "role", id: roleId },
        details: (r) => ({
          from: r.from,
          to: r.to,
          ...(r.role.attachmentCount === null ? {} : { attachmentCount: r.role.attachmentCount }),
          ...(r.role.closeOutDeclinedCount === null
            ? {}
            : { declinedCount: r.role.closeOutDeclinedCount, declinedApplicationIds: r.declinedApplicationIds }),
        }),
      },
      (tx, a) =>
        changeRoleStatusTx(tx, roleId, parsed.data.to, {
          attachmentCount: parsed.data.attachmentCount,
          declineReason: parsed.data.declineReason,
          actorUserId: a.userId,
        }),
    );
    if (result?.to === "open") scheduleRolePosts(actor as UserActor, roleId, false);
    return result ? ok(result) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
}

/**
 * Deletes a Draft role (never one with candidates or under a legal hold).
 * Needs `role.manage`; refused for a limited role the user is not on. Event
 * `role.deleted` with the role id and status only; earlier events stay.
 */
export async function deleteDraftRole(actor: Actor | null, roleId: string): Promise<ActionResult<null>> {
  const refused = await permissionFirst<null>(actor, "role.manage", "role.deleted", { type: "role", id: roleId });
  if (refused) return refused;
  if (!roleIdSchema.safeParse(roleId).success) return fail("not_found", ROLE_NOT_FOUND);
  try {
    const result = await withAccess<{ status: "draft" } | null>(
      actor,
      { permission: "role.manage", action: "role.deleted", record: { type: "role", id: roleId }, details: (r) => ({ status: r.status }) },
      (tx) => deleteDraftRoleTx(tx, roleId),
    );
    return result ? ok(null) : fail("not_found", ROLE_NOT_FOUND);
  } catch (error) {
    return hiringResult(error);
  }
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
