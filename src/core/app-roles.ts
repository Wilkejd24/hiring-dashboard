/** App roles (AD-2). Kept free of database imports so client components can use it. */
export const appRoles = ["admin", "hiring_manager", "interviewer"] as const;
export type AppRole = (typeof appRoles)[number];
