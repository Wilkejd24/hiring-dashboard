export type NavKey = "home" | "hiring" | "today" | "roles" | "reports" | "keep-in-mind" | "settings";
export type NavItem = { key: NavKey; href: string; label: string; pages?: NavItem[] };

/** Whether the current path belongs to a nav item's section (E10-REQ-0204). */
const within = (p: string, base: string) => p === base || p.startsWith(`${base}/`);

/** Story 19.2: the portal home, Settings, and everything else, which is Hiring (the only module so far). */
export function sectionOf(pathname: string): "home" | "settings" | "hiring" {
  return pathname === "/" ? "home" : within(pathname, "/settings") ? "settings" : "hiring";
}

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.key === "home") return pathname === "/";
  if (item.key === "hiring") return sectionOf(pathname) === "hiring";
  if (item.key === "today") return within(pathname, "/today") || within(pathname, "/needs-you");
  return within(pathname, `/${item.key}`);
}
