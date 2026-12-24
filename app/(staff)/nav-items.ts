export type NavKey = "home" | "hiring" | "today" | "roles" | "reports" | "keep-in-mind" | "onboarding" | "receipts" | "my-receipts" | "mileage" | "spending" | "new-hires" | "checklists" | "good-to-know" | "settings";
export type NavItem = { key: NavKey; href: string; label: string; pages?: NavItem[] };

/** Whether the current path belongs to a nav item's section (E10-REQ-0204). */
const within = (p: string, base: string) => p === base || p.startsWith(`${base}/`);

/** Story 19.2: the portal home (with one's own tasks, story 20.3), Settings, Onboarding (story 20.2), and everything else, which is Hiring. */
export function sectionOf(pathname: string): "home" | "settings" | "onboarding" | "receipts" | "hiring" {
  if (pathname === "/" || within(pathname, "/my-tasks")) return "home";
  if (within(pathname, "/settings")) return "settings";
  if (within(pathname, "/onboarding")) return "onboarding";
  return within(pathname, "/receipts") ? "receipts" : "hiring";
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.key === "home") return sectionOf(pathname) === "home";
  if (item.key === "hiring" || item.key === "onboarding" || item.key === "receipts") return sectionOf(pathname) === item.key;
  if (item.key === "new-hires") return within(pathname, "/onboarding");
  // The receipt module's first page also covers checking one receipt (story 21.2).
  if (item.key === "my-receipts") return sectionOf(pathname) === "receipts" && !within(pathname, "/receipts/mileage") && !within(pathname, "/receipts/spending");
  if (item.key === "mileage" || item.key === "spending") return within(pathname, `/receipts/${item.key}`);
  // Checklists and Good to know are Settings pages: the Settings entry is the one marked there.
  if (item.key === "checklists" || item.key === "good-to-know") return false;
  if (item.key === "today") return within(pathname, "/today") || within(pathname, "/needs-you");
  return within(pathname, `/${item.key}`);
}
