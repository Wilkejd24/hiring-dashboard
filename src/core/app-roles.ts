/** App roles (AD-2). Kept free of database imports so client components can use it. */
export const appRoles = ["admin", "hiring_manager", "interviewer", "staff"] as const;
export type AppRole = (typeof appRoles)[number];

/**
 * Story 19.22: how far each person may go in a module, set person by person. Hiring's level and "portal admin" are kept
 * in `app_role` (staff = no hiring); the other modules have a column each. Anything missing or unknown counts as off.
 */
export const onboardingLevels = ["off", "view", "manage"] as const;
export type OnboardingLevel = (typeof onboardingLevels)[number];
export const receiptsLevels = ["off", "own", "setup"] as const;
export type ReceiptsLevel = (typeof receiptsLevels)[number];
export const communicationsLevels = ["off", "view", "manage"] as const;
export type CommunicationsLevel = (typeof communicationsLevels)[number];
