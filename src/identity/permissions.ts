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
  // Story 19.3: keep the links and the pinned notice on the portal home (Settings → Home page). Admins only;
  // everyone signed in reads them.
  "portal.manage",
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
 * (story 6.9, decision 2026-12-15) + keep the portal home's links and notice
 * (story 19.3) + delete an applicant permanently (story 6.11,
 * hiring manager's decision of 2026-12-15) + every hiring manager permission;
 * hiring manager = all hiring work; interviewer = view candidates, search them
 * (story 2.5, E02-REQ-37, 43) + write own notes; staff (story 19.1) = nothing of
 * hiring at all, so everyone at the church can sign in. An onboarding task
 * given to them is the one thing they see (story 20.3, src/access/my-tasks.ts),
 * and it needs no permission.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AppRole, readonly Permission[]>> = {
  admin: ["user.manage", "access_log.read", "record.export_all", "candidate.delete", "document.erase", "portal.manage", ...HIRING_MANAGER],
  hiring_manager: HIRING_MANAGER,
  interviewer: ["candidate.view", "note.write_own", "candidate.search"],
  staff: [],
};

export function can(role: AppRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/**
 * The app roles that may view candidates. Only these people may be picked for
 * hiring work and emailed about roles or candidates: queries that choose people
 * filter on this list as well as `user.active`, and it is read when sending, so
 * an old row naming someone who lost access reaches nobody (story 19.1).
 */
export const CANDIDATE_VIEWERS: AppRole[] = appRoles.filter((role) => can(role, "candidate.view"));

const APP_ROLE_LABELS: Record<AppRole, string> = {
  admin: "Admin",
  hiring_manager: "Hiring manager",
  interviewer: "Interviewer",
  staff: "Staff",
};

/** What each app role can see, in one line, for whoever is choosing one (Settings → Users). */
export const APP_ROLE_SUMMARIES: Record<AppRole, string> = {
  admin: "All of hiring, plus users, the access log and full export.",
  hiring_manager: "All of hiring: roles, candidates, messages and reports.",
  interviewer: "Roles and candidates, to read and add their own notes.",
  staff: "The home page and onboarding tasks given to them. Nothing else about hiring.",
};

export function appRoleLabel(role: AppRole): string {
  return APP_ROLE_LABELS[role] ?? role;
}
