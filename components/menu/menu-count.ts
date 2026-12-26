import type { NavItem, NavKey } from "./nav-items";

/** Story 19.8: the menu's numbers, by entry. An entry with nothing waiting is not in it. */
export type MenuCounts = Partial<Record<NavKey, number>>;

/** An entry's own number, or for a module's entry the sum of its pages (less any that show their own). */
export function countOf(item: NavItem, counts: MenuCounts, shownApart: ReadonlySet<NavKey> = new Set()): number {
  if (!item.pages) return counts[item.key] ?? 0;
  return item.pages.reduce((n, p) => n + (shownApart.has(p.key) ? 0 : (counts[p.key] ?? 0)), 0);
}

export const countText = (n: number) => (n > 99 ? "99+" : String(n));

/** What a screen reader says for an entry with a number: "Requests, 2 waiting". */
export const countLabel = (label: string, n: number) => (n > 0 ? `${label}, ${n > 99 ? "more than 99" : n} waiting` : undefined);
