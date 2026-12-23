export type NavKey = "home" | "needs-you" | "roles" | "reports" | "keep-in-mind" | "settings";
export type NavItem = { key: NavKey; href: string; label: string };

/** Whether the current path belongs to a nav item's section (E10-REQ-0204). */
const within = (p: string, base: string) => p === base || p.startsWith(`${base}/`);

export function isActive(item: NavItem, pathname: string): boolean {
  if (item.key === "home") return pathname === "/";
  if (item.key === "needs-you") return pathname === "/" || within(pathname, "/needs-you");
  if (item.key === "roles") return within(pathname, "/roles");
  return within(pathname, `/${item.key}`);
}
