import {
  appRoles,
  communicationsLevels,
  onboardingLevels,
  receiptsLevels,
  type AppRole,
  type CommunicationsLevel,
  type OnboardingLevel,
  type ReceiptsLevel,
} from "@/data/core/app-roles";

export { appRoles, type AppRole, type CommunicationsLevel, type OnboardingLevel, type ReceiptsLevel };

/**
 * Every permission the app checks. Later epics add rows here and to the tables
 * below; nowhere else decides who may do what. Code asks for a permission, never
 * for a role or a level by name (story 19.22).
 */
export const permissions = [
  "user.manage",
  "access_log.read",
  "role.manage",
  // Every role, a limited one too (Epic 16 story 2). Admins only.
  "role.view_all",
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
  // Correct a contact someone else logged. Admins only.
  "contact.correct_any",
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
  // Story 19.22: see new hires and how they are getting on.
  "onboarding.view",
  // Epic 8, story 8.3: run onboarding and keep its checklists (Settings → Onboarding).
  "onboarding.manage",
  // Story 19.3: keep the links and the pinned notice on the portal home (Settings → Home page). Admins only;
  // everyone signed in reads them.
  "portal.manage",
  // Story 21.1, receipts and mileage. One's own receipts and trips.
  "receipts.use",
  // Everything handed in, and marking it paid back. Only finance access brings it: no role does, admin included.
  "receipts.finance",
  // The chart of accounts and mileage rates (Settings → Receipts).
  "receipts.set_up",
  // Moving from the old receipt app (Settings → Receipts → Move from the old app). Admins only: finance access does not bring it.
  "receipts.move",
  // Story 22.1, communications. See the plan and ask for things.
  "communications.view",
  // Change it, answer requests, and its settings.
  "communications.manage",
  // Story 22.9: the Planning Center key (Settings → Communications). Admins only.
  "communications.connect",
  // Story 19.22: see and do a job someone gave to this person. Everyone, with or without the module.
  "communications.own_job",
  // Epic 24, time off: ask for it and see one's own. Everyone; who answers is a setting, not a permission.
  "time_off.use",
  // Choosing who answers (Settings → Time off). Admins only.
  "time_off.set_up",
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
];

/**
 * Hiring's level and "Portal admin", both kept in `app_role`. Hiring manager = all hiring work; interviewer = view and
 * search candidates and write own notes; staff = no hiring. Admin = all of hiring and onboarding, setting up every
 * module, and what only an admin does: people, Home, the access log, exports, deleting for good, moving from the old
 * receipt app and connecting Planning Center. Finance is never part of it.
 *
 * An admin has every module (each save stores the top levels). Seeing Receipts and Communications still follows their
 * stored level: the change to levels gave nobody a module that was open to nobody.
 */
export const ROLE_PERMISSIONS: Readonly<Record<AppRole, readonly Permission[]>> = {
  admin: [
    "user.manage",
    "access_log.read",
    "record.export_all",
    "candidate.delete",
    "document.erase",
    "portal.manage",
    "role.view_all",
    "contact.correct_any",
    "onboarding.view",
    "onboarding.manage",
    "receipts.set_up",
    "receipts.move",
    "communications.manage",
    "communications.connect",
    "time_off.set_up",
    ...HIRING_MANAGER,
  ],
  hiring_manager: HIRING_MANAGER,
  interviewer: ["candidate.view", "note.write_own", "candidate.search"],
  staff: [],
};

/** What each level of the other modules brings (story 19.22). */
export const LEVEL_PERMISSIONS: {
  readonly onboardingLevel: Readonly<Record<OnboardingLevel, readonly Permission[]>>;
  readonly receiptsLevel: Readonly<Record<ReceiptsLevel, readonly Permission[]>>;
  readonly communicationsLevel: Readonly<Record<CommunicationsLevel, readonly Permission[]>>;
} = {
  onboardingLevel: { off: [], view: ["onboarding.view"], manage: ["onboarding.view", "onboarding.manage"] },
  receiptsLevel: { off: [], own: ["receipts.use"], setup: ["receipts.use", "receipts.set_up"] },
  communicationsLevel: { off: [], view: ["communications.view"], manage: ["communications.view", "communications.manage"] },
};

/** What finance access adds, whatever else a person has (story 21.1). */
export const FINANCE_PERMISSIONS: readonly Permission[] = ["receipts.finance", "receipts.set_up"];

/**
 * What the older communications switch still gives (story 22.1). Saving someone's access sets it from their level, so it
 * only matters for a person not saved since levels came, who could set Communications up while it was open to nobody.
 */
export const COMMUNICATIONS_PERMISSIONS: readonly Permission[] = ["communications.manage"];

/** What everyone who can sign in may do. */
export const EVERYONE_PERMISSIONS: readonly Permission[] = ["communications.own_job", "time_off.use"];

/** What one person may do is decided from these. Anything left out, or not a level there is, counts as off. */
export type Access = {
  appRole: AppRole;
  onboardingLevel?: OnboardingLevel;
  receiptsLevel?: ReceiptsLevel;
  communicationsLevel?: CommunicationsLevel;
  financeAccess?: boolean;
  communicationsAccess?: boolean;
};
/** Always the person, never a bare role: a role alone says nothing about their modules. */
export type Who = Access;

const has = <K extends string>(table: Readonly<Record<K, readonly Permission[]>>, key: K | null | undefined, permission: Permission) =>
  typeof key === "string" && Object.hasOwn(table, key) && table[key].includes(permission);

export function can(who: Who | null | undefined, permission: Permission): boolean {
  if (!who || !Object.hasOwn(ROLE_PERMISSIONS, who.appRole)) return false;
  return (
    has(ROLE_PERMISSIONS, who.appRole, permission) ||
    has(LEVEL_PERMISSIONS.onboardingLevel, who.onboardingLevel, permission) ||
    has(LEVEL_PERMISSIONS.receiptsLevel, who.receiptsLevel, permission) ||
    has(LEVEL_PERMISSIONS.communicationsLevel, who.communicationsLevel, permission) ||
    (who.financeAccess === true && FINANCE_PERMISSIONS.includes(permission)) ||
    (who.communicationsAccess === true && COMMUNICATIONS_PERMISSIONS.includes(permission)) ||
    EVERYONE_PERMISSIONS.includes(permission)
  );
}

/**
 * Someone in a limited role only because they were invited to interview (Epic 16 story 2): they read that candidate and
 * write their own note, whatever they may do elsewhere.
 */
export const asInvited = (who: Who): Who => ({ appRole: "interviewer", onboardingLevel: can(who, "onboarding.view") ? "view" : "off" });

/** Of a new hire, this person sees only the tasks given to them (story 20.3). */
export const seesOnlyTasks = (who: Who): boolean => !can(who, "candidate.view") && !can(who, "onboarding.view");

/** What someone's access is set to: every part, so that nothing is ever left as it happened to be. */
export type FullAccess = {
  appRole: AppRole;
  onboardingLevel: OnboardingLevel;
  receiptsLevel: ReceiptsLevel;
  communicationsLevel: CommunicationsLevel;
  financeAccess: boolean;
};

/** Hiring as people set it; `admin` is the separate "Portal admin" switch. */
export const hiringLevels = ["staff", "interviewer", "hiring_manager"] as const;
export type HiringLevel = (typeof hiringLevels)[number];

/** Every module at the top, as an admin has it. Finance is kept as given. */
export const adminAccess = (financeAccess: boolean): FullAccess => ({ appRole: "admin", onboardingLevel: "manage", receiptsLevel: "setup", communicationsLevel: "manage", financeAccess });

/** What someone new starts with: their own receipts, and Communications to view and ask. */
export const NEW_PERSON_ACCESS: FullAccess = { appRole: "staff", onboardingLevel: "off", receiptsLevel: "own", communicationsLevel: "view", financeAccess: false };

/** Access as it is stored: an admin has every module, and finance goes with Receipts. */
export function settledAccess(access: FullAccess): FullAccess {
  if (access.appRole === "admin") return adminAccess(access.financeAccess);
  return { ...access, financeAccess: access.financeAccess && access.receiptsLevel !== "off" };
}

/** Whether `to` gives anything `from` does not. */
export const raises = (from: Who, to: FullAccess): boolean =>
  // An admin's modules are theirs by being an admin, whatever is stored.
  permissions.some((p) => can({ ...to, communicationsAccess: false }, p) && !can(from.appRole === "admin" ? { ...from, ...adminAccess(from.financeAccess === true) } : from, p));

export { communicationsLevels, onboardingLevels, receiptsLevels };
