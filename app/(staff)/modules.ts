import type { CommunicationsOpenTo } from "@/src/communications/model";
import { can, communicationsOpenFor, receiptsOpenFor, type Permission, type Who } from "@/src/identity/permissions";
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
  // Story 22.1: also follows Settings → Communications, "Open to".
  { key: "communications", title: "Communications", href: "/communications", permission: "communications.view" },
] as const satisfies readonly {
  key: "hiring" | "onboarding" | "receipts" | "communications";
  title: string;
  href: string;
  permission: Permission;
}[];

export type PortalModule = (typeof MODULES)[number];

export const modulesFor = (who: Who, receiptsOpenTo: ReceiptsOpenTo, communicationsOpenTo: CommunicationsOpenTo = "nobody"): PortalModule[] =>
  MODULES.filter((m) =>
    m.key === "receipts" ? receiptsOpenFor(receiptsOpenTo, who) : m.key === "communications" ? communicationsOpenFor(communicationsOpenTo, who) : can(who, m.permission),
  );
