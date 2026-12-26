// The one place to import the role operations from; each job is in its own file beside this one.

/**
 * Roles through the data access layer (E02-REQ-01..09, 41, 46, AD-4).
 * Changes need `role.manage`; reads need `candidate.view` (interviewers too).
 * Audit details hold only ids, enum values and counts (AD-15).
 */

export type { RoleDetail, RoleSummary } from "@/src/hiring/roles";
export type { ApplicationListItem } from "@/src/hiring/application-list";
export type { LastContact } from "@/src/comms/contacts";
export type { CurrentVotes } from "@/src/hiring/vote-model";
export type { DecisionReadout } from "@/src/comms/decisions";
export type { NeedsYouReason } from "./needs-you";

export { type RoleListItem, listRoles, type RolePage, type RoleListPage, getRoleList, getRoleListBeside, getRole, getRolePreview } from "./role-reads";
export { FORBIDDEN_MESSAGE, ROLE_NOT_FOUND, hiringResult, permissionFirst } from "./role-results";
export { createRole, updateRole, updateRolePublic, changeRoleStatus, deleteDraftRole } from "./role-changes";
export { saveStages, changeStage } from "./role-stage-changes";
