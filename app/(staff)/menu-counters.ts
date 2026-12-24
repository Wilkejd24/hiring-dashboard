import { actorFromSession, isAccessRefused, type UserActor } from "@/src/access";
import { countRequestsForMenu } from "@/src/access/communication-requests";
import { getCommunicationsOpenTo } from "@/src/access/communications";
import { countLateTasksForMenu } from "@/src/access/onboarding-staff";
import { countSentBackForMenu, countWaitingForMenu } from "@/src/access/receipts-hand-in";
import { getReceiptsOpenTo } from "@/src/access/receipts-setup";
import { countTodayForMenu } from "@/src/access/today";
import { errorFields } from "@/src/core/log";
import { can, type Permission } from "@/src/identity/permissions";
import type { StaffSession } from "@/src/identity/session";
import type { MenuCounts } from "./menu-count";
import { modulesFor, type PortalModule } from "./modules";
import type { NavKey } from "./nav-items";

type Counter = {
  module: PortalModule["key"];
  /** Not asked for someone without it, so the menu never leaves a refusal in the access log. */
  needs: Permission;
  /** A count in `src/access/`, beside the list the entry leads to and by that list's own rules. */
  count: (actor: UserActor) => Promise<number>;
};

/**
 * Story 19.8: where a module names its own count. One line here, keyed by the menu entry it sits on, and both menus
 * show it, add it to the module's own entry and read it out. The count itself is made in `src/access/`, where counting writes no log line.
 */
export const MENU_COUNTERS: Partial<Record<NavKey, Counter>> = {
  today: { module: "hiring", needs: "candidate.view", count: (a) => countTodayForMenu(a) },
  "new-hires": { module: "onboarding", needs: "onboarding.manage", count: (a) => countLateTasksForMenu(a) },
  "my-receipts": { module: "receipts", needs: "receipts.use", count: (a) => countSentBackForMenu(a, "receipt") },
  mileage: { module: "receipts", needs: "receipts.use", count: (a) => countSentBackForMenu(a, "trip") },
  finance: { module: "receipts", needs: "receipts.finance", count: countWaitingForMenu },
  "my-requests": { module: "communications", needs: "communications.view", count: countRequestsForMenu },
};

/** Every number for one person's menu. A count that fails is left out; the rest still come. */
export async function readMenuCounts(staff: StaffSession): Promise<MenuCounts> {
  const [receipts, communications] = await Promise.all([getReceiptsOpenTo(), getCommunicationsOpenTo()]);
  const open = new Set(modulesFor(staff, receipts, communications).map((m) => m.key));
  const actor = actorFromSession(staff);
  const found = await Promise.all(
    (Object.entries(MENU_COUNTERS) as [NavKey, Counter][])
      .filter(([, c]) => open.has(c.module) && can(actor, c.needs))
      .map(async ([key, c]) => {
        try {
          return [key, await c.count(actor)] as const;
        } catch (error) {
          if (!isAccessRefused(error)) console.error("menu.count_failed", { key, ...errorFields(error) });
          return [key, 0] as const;
        }
      }),
  );
  return Object.fromEntries(found.filter(([, n]) => n > 0));
}
