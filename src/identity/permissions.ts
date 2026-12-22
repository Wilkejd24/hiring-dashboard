import { appRoles, type AppRole } from "@/src/core/app-roles";

export { appRoles, type AppRole };

/**
 * Every permission the app checks. Later epics add rows here and to
 * ROLE_PERMISSIONS; nowhere else decides who may do what.
 */
export const permissions = [
  "user.manage",
  "access_log.read",
  "role.manage",
  "candidate.view",
  "candidate.manage",
  "document.manage",
  "note.write_own",
  "application.move",
  "rating.set",
  "candidate.search",
  "candidate.import",
  "writeup.manage",
  "share_link.manage",
  "message.send",
  "record.manage",
  "committee_feedback.manage",
  "vote.record",
  "candidate_step.manage",
  "record.export_all",
  // Story 6.11: archive (hide) an applicant added by mistake; delete one permanently (admin only).
  "candidate.archive",
  "candidate.delete",
  // Erase a removed document for good: the file, its text and its name. Admins only.
  "document.erase",
  // Epic 8, story 8.3: keep the onboarding checklist templates (Settings → Onboarding). Not interviewers.
  "onboarding.manage",
] as const;
export type Permission = (typeof permissions)[number];

const HIRING_MANAGER: readonly Permission[] = [
  "role.manage",
  "candidate.view",
  "candidate.manage",
  "document.manage",
  "note.write_own",
  "application.move",
  "rating.set",
  "candidate.search",
  "candidate.import",
  "writeup.manage",
  "share_link.manage",
  "message.send",
  "record.manage",
  "committee_feedback.manage",
  "vote.record",
  "candidate_step.manage",
  "candidate.archive",
  "onboarding.manage",
];

/**
 * The approved permission table (Notes, 2026-12-13):
 * admin = manage users + read the access log + export the whole system
 * (story 6.9, decision 2026-12-15) + delete an applicant permanently (story 6.11,
 * hiring manager's decision of 2026-12-15) + every hiring manager permission;
 * hiring manager = all hiring work; interviewer = view candidates, search them
 * (story 2.5, E02-REQ-37, 43) + write own notes.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AppRole, readonly Permission[]>> = {
  admin: ["user.manage", "access_log.read", "record.export_all", "candidate.delete", "document.erase", ...HIRING_MANAGER],
  hiring_manager: HIRING_MANAGER,
  interviewer: ["candidate.view", "note.write_own", "candidate.search"],
};

export function can(role: AppRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

const APP_ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  hiring_manager: "Hiring manager",
  interviewer: "Interviewer",
};

export function appRoleLabel(role: AppRole): string {
  return APP_ROLE_LABELS[role] ?? role;
}
