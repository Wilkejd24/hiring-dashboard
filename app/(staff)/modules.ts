import { can, receiptsOpenFor, type Permission, type Who } from "@/src/identity/permissions";
import type { ReceiptsOpenTo } from "@/src/receipts/model";

/**
 * Story 19.2: the portal's modules, one list, each with the permission it needs. Home draws a tile and the menu an
 * entry for each one the viewer may use. A module that is not built is not here.
 */
export const MODULES = [
  { key: "hiring", title: "Hiring", href: "/today", permission: "candidate.view" },
  // Story 20.2: whoever reads an onboarding may open it; what each sees there follows the limited-role rule.
  { key: "onboarding", title: "Onboarding", href: "/onboarding", permission: "candidate.view" },
  // Story 21.1: also follows Settings → Receipts, "Open to".
  { key: "receipts", title: "Receipts", href: "/receipts", permission: "receipts.use" },
] as const satisfies readonly {
  key: "hiring" | "onboarding" | "receipts";
  title: string;
  href: string;
  permission: Permission;
}[];

export type PortalModule = (typeof MODULES)[number];

export const modulesFor = (who: Who, receiptsOpenTo: ReceiptsOpenTo): PortalModule[] =>
  MODULES.filter((m) => (m.key === "receipts" ? receiptsOpenFor(receiptsOpenTo, who) : can(who, m.permission)));
