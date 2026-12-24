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
  /**
   * A count in `src/access/`, beside the list the entry leads to and by that list's own rules. One read that knows the
   * numbers of several entries answers with them by entry.
   */
  count: (actor: UserActor) => Promise<number | MenuCounts>;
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
  // One read for both: those waiting for an answer sit on To do, one's own unseen answers on My requests.
  "my-requests": {
    module: "communications",
    needs: "communications.view",
    count: async (a) => {
      const { toAnswer, own } = await countRequestsForMenu(a);
      return { "comms-todo": toAnswer, "my-requests": own };
    },
  },
};

/** How many counts run at once. Each holds one database connection, so this is all a menu read uses at a time. */
const AT_ONCE = 2;

/** Every number for one person's menu. A count that fails is left out; the rest still come. */
export async function readMenuCounts(staff: StaffSession): Promise<MenuCounts> {
  const [receipts, communications] = await Promise.all([getReceiptsOpenTo(), getCommunicationsOpenTo()]);
  const open = new Set(modulesFor(staff, receipts, communications).map((m) => m.key));
  const actor = actorFromSession(staff);
  const waiting = (Object.entries(MENU_COUNTERS) as [NavKey, Counter][]).filter(([, c]) => open.has(c.module) && can(actor, c.needs));
  const found: MenuCounts = {};
  const lane = async () => {
    for (let next = waiting.shift(); next; next = waiting.shift()) {
      const [key, counter] = next;
      try {
        const n = await counter.count(actor);
        Object.assign(found, typeof n === "number" ? { [key]: n } : n);
      } catch (error) {
        if (!isAccessRefused(error)) console.error("menu.count_failed", { key, ...errorFields(error) });
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  return Object.fromEntries(Object.entries(found).filter(([, n]) => n > 0));
}
