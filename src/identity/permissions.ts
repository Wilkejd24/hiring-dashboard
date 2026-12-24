import { appRoles, type AppRole } from "@/src/core/app-roles";
import type { CommunicationsOpenTo } from "@/src/communications/model";
import type { ReceiptsOpenTo } from "@/src/receipts/model";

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
  // Story 21.1, receipts and mileage. One's own receipts and trips: every active person.
  "receipts.use",
  // Everything handed in, and marking it paid back. Only finance access brings it: no role does, admin included.
  "receipts.finance",
  // The chart of accounts, mileage rates and who the module is open to (Settings → Receipts).
  "receipts.set_up",
  // Moving from the old receipt app (Settings → Receipts → Move from the old app). Admins only: finance access does not bring it.
  "receipts.move",
  // Story 22.1, communications. See the plan: every active person.
  "communications.view",
  // Change it, and its settings: admins, and anyone with communications access.
  "communications.manage",
  // Story 22.9: the Planning Center key (Settings → Communications). Admins only: communications access does not bring it.
  "communications.connect",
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
  "receipts.use",
  "communications.view",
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
  admin: ["user.manage", "access_log.read", "record.export_all", "candidate.delete", "document.erase", "portal.manage", "receipts.set_up", "receipts.move", "communications.manage", "communications.connect", ...HIRING_MANAGER],
  hiring_manager: HIRING_MANAGER,
  interviewer: ["candidate.view", "note.write_own", "candidate.search", "receipts.use", "communications.view"],
  staff: ["receipts.use", "communications.view"],
};

/** What a person's finance access adds to their role (story 21.1). */
export const FINANCE_PERMISSIONS: readonly Permission[] = ["receipts.finance", "receipts.set_up"];

/** What a person's communications access adds to their role (story 22.1). */
export const COMMUNICATIONS_PERMISSIONS: readonly Permission[] = ["communications.manage"];

/**
 * Who is asked about: a role, or a person, whose finance and communications access count too. A bare role has neither,
 * so a check that passes only the role can only say no to what a switch gives.
 */
export type Who = AppRole | { appRole: AppRole; financeAccess?: boolean; communicationsAccess?: boolean };

export function can(who: Who | null | undefined, permission: Permission): boolean {
  if (!who) return false;
  const role = typeof who === "string" ? who : who.appRole;
  const rolePermissions = ROLE_PERMISSIONS[role];
  if (!rolePermissions) return false;
  if (rolePermissions.includes(permission)) return true;
  if (typeof who === "string") return false;
  return (who.financeAccess === true && FINANCE_PERMISSIONS.includes(permission)) || (who.communicationsAccess === true && COMMUNICATIONS_PERMISSIONS.includes(permission));
}

/** Whether the receipt module's tile, menu entry and pages exist for this person (Settings → Receipts, "Open to"). */
export function receiptsOpenFor(openTo: ReceiptsOpenTo, who: Who): boolean {
  if (!can(who, "receipts.use")) return false;
  if (openTo === "everyone") return true;
  return openTo === "admins" && (typeof who === "string" ? who : who.appRole) === "admin";
}

/**
 * Whether Communications exists for this person (Settings → Communications, "Open to"). Whoever may change it gets in
 * as soon as it is open to at least admins.
 */
export function communicationsOpenFor(openTo: CommunicationsOpenTo, who: Who): boolean {
  if (!can(who, "communications.view")) return false;
  if (openTo === "everyone") return true;
  return openTo === "admins" && can(who, "communications.manage");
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
