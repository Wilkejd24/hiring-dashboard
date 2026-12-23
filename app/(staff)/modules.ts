import { can, type Permission } from "@/src/identity/permissions";
import type { AppRole } from "@/src/core/app-roles";

/**
 * Story 19.2: the portal's modules, one list, each with the permission it needs. Home draws a tile and the menu an
 * entry for each one the viewer may use. A module that is not built is not here.
 */
const MODULES = [
  { key: "hiring", title: "Hiring", href: "/today", permission: "candidate.view" },
  // Story 20.2: whoever reads an onboarding may open it; what each sees there follows the limited-role rule.
  { key: "onboarding", title: "Onboarding", href: "/onboarding", permission: "candidate.view" },
] as const satisfies readonly {
  key: "hiring" | "onboarding";
  title: string;
  href: string;
  permission: Permission;
}[];

export type PortalModule = (typeof MODULES)[number];

export const modulesFor = (role: AppRole): PortalModule[] => MODULES.filter((m) => can(role, m.permission));
