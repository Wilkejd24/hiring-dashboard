import { actorFromSession, isAccessRefused, type UserActor } from "@/data/access";
import { countRequestsForMenu } from "@/data/access/communications-requests";
import { countLateLeaving } from "@/data/access/offboarding-counts";
import { countLateTasksForMenu } from "@/data/access/onboarding-staff";
import { countSentBackForMenu, countWaitingForMenu } from "@/data/access/receipts-hand-in";
import { countTimeOffForMenu } from "@/data/access/time-off-views";
import { countTodayForMenu } from "@/data/access/today";
import { errorFields } from "@/data/core/log";
import { can, type Permission } from "@/data/identity/permissions";
import type { StaffSession } from "@/data/identity/session";
import type { MenuCounts } from "./menu-count";
import { modulesFor, type PortalModule } from "./modules";
import type { NavKey } from "./nav-items";

type Counter = {
  /** None: everyone's. */
  module?: PortalModule["key"];
  /** Not asked for someone without it, so the menu never leaves a refusal in the access log. */
  needs: Permission;
  /**
   * A count in `data/access/`, beside the list the entry leads to and by that list's own rules. One read that knows the
   * numbers of several entries answers with them by entry.
   */
  count: (actor: UserActor) => Promise<number | MenuCounts>;
};

async function countNewHires(actor: UserActor): Promise<number | MenuCounts> {
  if (can(actor, "onboarding.view")) return countLateTasksForMenu(actor);
  const late = await countLateLeaving(actor);
  return late ? { "new-hires": late } : {};
}

/**
 * Story 19.8: where a module names its own count. One line here, keyed by the menu entry it sits on, and both menus
 * show it, add it to the module's own entry and read it out. The count itself is made in `data/access/`, where counting writes no log line.
 */
export const MENU_COUNTERS: Partial<Record<NavKey, Counter>> = {
  // Epic 24: requests for time off that wait for this person. Home has no module.
  home: { needs: "time_off.use", count: (a) => countTimeOffForMenu(a) },
  today: { module: "hiring", needs: "candidate.view", count: (a) => countTodayForMenu(a) },
  // Story 26.5: someone with no Onboarding module may still run an offboarding, so this asks everyone.
  "new-hires": { needs: "time_off.use", count: countNewHires },
  "my-receipts": { module: "receipts", needs: "receipts.use", count: (a) => countSentBackForMenu(a, "receipt") },
  mileage: { module: "receipts", needs: "receipts.use", count: (a) => countSentBackForMenu(a, "trip") },
  finance: { module: "receipts", needs: "receipts.finance", count: countWaitingForMenu },
  "my-requests": { module: "communications", needs: "communications.view", count: (a) => countRequestsForMenu(a) },
};

/** How many counts run at once. Each holds one database connection, so this is all a menu read uses at a time. */
const AT_ONCE = 2;

/** Every number for one person's menu. A count that fails is left out; the rest still come. */
export async function readMenuCounts(staff: StaffSession, except: readonly NavKey[] = []): Promise<MenuCounts> {
  const open = new Set(modulesFor(staff).map((m) => m.key));
  const actor = actorFromSession(staff);
  const waiting = (Object.entries(MENU_COUNTERS) as [NavKey, Counter][]).filter(([key, c]) => !except.includes(key) && (!c.module || open.has(c.module)) && can(actor, c.needs));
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
