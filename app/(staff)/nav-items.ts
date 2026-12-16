export type NavKey = "needs-you" | "roles" | "settings";
export type NavItem = { key: NavKey; href: string; label: string };

/** Whether the current path belongs to a nav item's section (E10-REQ-0204). */
export function isActive(item: NavItem, pathname: string): boolean {
  if (item.key === "needs-you") return pathname === "/" || pathname.startsWith("/needs-you");
  if (item.key === "roles") return pathname.startsWith("/roles");
  return pathname.startsWith("/settings");
}
