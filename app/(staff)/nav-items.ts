import { settingsGroupOf } from "./settings/list";

export type NavKey = "home" | "hiring" | "today" | "roles" | "reports" | "keep-in-mind" | "onboarding" | "receipts" | "my-receipts" | "mileage" | "spending" | "finance" | "communications" | "this-week" | "comms-calendar" | "comms-todo" | "my-requests" | "new-hires" | "checklists" | "good-to-know" | "hiring-settings" | "receipts-settings" | "comms-settings" | "settings";
/** `also`: sections this entry is marked for besides its own, where their module is not in the menu. */
export type NavItem = { key: NavKey; href: string; label: string; pages?: NavItem[]; also?: string[] };

/** Story 19.10: practice has its own bar in place of the top bar, and its own +. */
export const isPractice = (pathname: string) => pathname.startsWith("/receipts/practice/");

/** Whether the current path belongs to a nav item's section (E10-REQ-0204). */
const within = (p: string, base: string) => p === base || p.startsWith(`${base}/`);

/**
 * Story 19.2: the portal home (with one's own tasks, story 20.3), Settings, Onboarding (story 20.2), and everything else,
 * which is Hiring. Story 19.7: a module's settings pages belong to their module; the rest of `/settings` is Settings.
 */
export function sectionOf(pathname: string): "home" | "settings" | "onboarding" | "receipts" | "communications" | "hiring" {
  if (pathname === "/" || within(pathname, "/my-tasks") || within(pathname, "/getting-started")) return "home";
  if (within(pathname, "/settings")) {
    const group = settingsGroupOf(pathname);
    return group && group !== "portal" ? group : "settings";
  }
  if (within(pathname, "/onboarding")) return "onboarding";
  if (within(pathname, "/communications")) return "communications";
  return within(pathname, "/receipts") ? "receipts" : "hiring";
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.key === "home") return sectionOf(pathname) === "home";
  if (item.key === "hiring" || item.key === "onboarding" || item.key === "receipts" || item.key === "communications") return sectionOf(pathname) === item.key;
  if (item.key === "settings") {
    const section = sectionOf(pathname);
    return section === "settings" || !!item.also?.includes(section);
  }
  if (item.key === "hiring-settings" || item.key === "receipts-settings" || item.key === "comms-settings") {
    const group = settingsGroupOf(pathname);
    return group === (item.key === "comms-settings" ? "communications" : item.key.replace("-settings", ""));
  }
  // Story 22.1: an item's own page belongs to the Calendar, as its back link says.
  if (item.key === "this-week") return pathname === "/communications";
  if (item.key === "comms-todo") return within(pathname, "/communications/to-do");
  if (item.key === "comms-calendar") return within(pathname, "/communications") && pathname !== "/communications" && !within(pathname, "/communications/to-do") && !within(pathname, "/communications/requests");
  if (item.key === "my-requests") return within(pathname, "/communications/requests");
  // Story 21.3: the module's first page and Mileage under it.
  if (item.key === "mileage") return within(pathname, "/receipts/mileage");
  if (item.key === "spending") return within(pathname, "/receipts/spending");
  if (item.key === "finance") return within(pathname, "/receipts/finance");
  if (item.key === "my-receipts") return within(pathname, "/receipts") && !["mileage", "spending", "finance"].some((p) => within(pathname, `/receipts/${p}`));
  if (item.key === "new-hires") return within(pathname, "/onboarding");
  if (item.key === "good-to-know") return within(pathname, "/settings/onboarding/good-to-know");
  if (item.key === "checklists") return within(pathname, "/settings/onboarding") && !within(pathname, "/settings/onboarding/good-to-know");
  if (item.key === "today") return within(pathname, "/today") || within(pathname, "/needs-you");
  return within(pathname, `/${item.key}`);
}
