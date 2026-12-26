"use client";

import type { CSSProperties } from "react";
import Link from "@/components/controls/link";
import { usePageChange } from "@/components/page-changes/page-change";
import { StaffIcon } from "@/components/icons/staff-icon";
import { usePathname } from "next/navigation";
import { Bookmark, BookOpen, BriefcaseBusiness, Calendar, Car, ChartColumn, ChartPie, ExternalLink, Inbox, List, ListChecks, LOGO, Receipt, Settings, Users, Wallet } from "@/components/icons/icons";
import { countLabel, countOf } from "@/components/menu/menu-count";
import { CountBadge, useMenuCounts } from "@/components/menu/menu-counts";
import { useFramePath, useOnePress } from "@/components/page-changes/frame-path";
import { frameSection, moduleAccent, moduleTint, SECTION_COLORS } from "@/components/appearance/module-colors";
import { isActive, sectionOf, type NavItem } from "@/components/menu/nav-items";

/** Home, Settings and the modules have a logo; a page inside a module has a line icon (story 19.23). */
export const ICON = { ...LOGO, today: Inbox, roles: BriefcaseBusiness, reports: ChartColumn, "keep-in-mind": Bookmark, "my-receipts": Receipt, mileage: Car, spending: ChartPie, finance: Wallet, "this-week": ListChecks, "comms-calendar": Calendar, "my-requests": Inbox, "new-hires": Users, checklists: List, "good-to-know": BookOpen, "hiring-settings": Settings, "receipts-settings": Settings, "comms-settings": Settings } as const;

/** Laptop sidebar (E10-REQ-0201). The user menu is rendered by the top bar and pinned to this column's foot. */
export function Sidebar({ items, jobs }: { items: NavItem[]; jobs: string }) {
  const pathname = usePathname();
  // Story 19.12: the menu is already that of the section pressed for, and the pressed entry has its selected look.
  // `aria-current` stays with the page that is on screen.
  const framed = useFramePath();
  const asked = usePageChange().to?.split(/[?#]/)[0];
  // Only a press on one of the menu's own entries moves the mark: a link inside the page leaves it where it is.
  const to = items.some((i) => i.href === asked || i.pages?.some((p) => p.href === asked)) ? asked : undefined;
  const counts = useMenuCounts();
  const onePress = useOnePress();
  // Story 19.2: a module's pages show under it while one of them is open.
  const section = sectionOf(framed);
  const inHiring = section === "hiring" && items.some((i) => i.key === "hiring");
  // Story 19.6: inside a module the whole menu is filled with its color.
  const filled = SECTION_COLORS[frameSection(section, items.map((i) => i.key))].frame !== null;
  return (
    <aside data-frame className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-(--frame-border) bg-(--frame-bg) min-[760px]:flex">
      <Link href="/" className="flex shrink-0 items-center gap-2.5 px-4 py-4 text-(--frame-text) no-underline hover:bg-(--frame-hover) hover:no-underline focus-visible:-outline-offset-2 focus-visible:outline-(--frame-focus)">
        <StaffIcon />
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold">Christ Community</span>
          <span className="text-xs font-semibold text-(--frame-muted)">Staff portal</span>
        </span>
      </Link>
      {/* Scrolls when a menu is longer than a short window, clear of the user menu at the foot. */}
      <div className="min-h-0 flex-1 overflow-y-auto pb-[76px]">
      <nav onClickCapture={onePress} aria-label="Main" className="px-3 py-0.5">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => (
            <li key={item.key}>
              {/* Story 19.8: an open module's pages show their own numbers. */}
              <Entry item={item} current={!item.pages && isActive(item, pathname)} active={!item.pages && isActive(item, framed)} to={item.pages && item.key === section ? (to === item.href ? "" : to) : to} filled={filled} count={item.pages && item.key === section ? 0 : countOf(item, counts)} />
              {item.pages && item.key === section ? (
                <ul className="mt-0.5 flex flex-col gap-0.5 pl-4">
                  {item.pages.map((page) => (
                    <li key={page.key}>
                      <Entry item={page} current={isActive(page, pathname)} active={isActive(page, framed)} to={to} filled={filled} count={countOf(page, counts)} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </nav>
      {inHiring ? (
        <div className="mx-3 mt-3 border-t border-(--frame-border) pt-3 pb-0.5">
          <a
            href={jobs}
            target="_blank"
            rel="noopener"
            className="flex items-center gap-2.5 rounded-(--radius) px-2.5 py-2 text-sm font-semibold text-(--frame-text) no-underline hover:bg-(--frame-hover) hover:no-underline focus-visible:outline-(--frame-focus)"
          >
            <span className="flex w-5 shrink-0 justify-center">
              <ExternalLink size={18} />
            </span>
            View job listings<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      ) : null}
      </div>
    </aside>
  );
}

/** Story 19.25: an entry of the white menu takes its module's color under the pointer, or with the keyboard on it. */
const TINTED = "text-(--frame-text) hover:bg-(--tint) hover:text-(--tint-on) hover:shadow-[inset_0_0_0_1px_var(--nav-edge)] focus-visible:bg-(--tint) focus-visible:text-(--tint-on) focus-visible:shadow-[inset_0_0_0_1px_var(--nav-edge)]";

function Entry({ item, current, active, to, filled, count }: { item: NavItem; current: boolean; active: boolean; to: string | undefined; filled: boolean; count: number }) {
  const Icon = ICON[item.key];
  const pressed = to === item.href;
  const selected = to ? pressed : active;
  const tint = selected || filled ? undefined : moduleTint(item.key);
  const ink = selected || filled ? undefined : moduleAccent(item.key);
  return (
    <Link
      href={item.href}
      data-tint={tint ? "" : undefined}
      style={{ ...tint, ...(ink ? { "--ink": ink } : {}) } as CSSProperties}
      aria-current={current ? "page" : undefined}
      data-selected={selected || undefined}
      data-pressed={pressed || undefined}
      aria-label={countLabel(item.label, count)}
      className={`group flex items-center gap-2.5 rounded-(--radius) px-2.5 py-2 text-sm font-semibold no-underline hover:no-underline focus-visible:outline-(--frame-focus) ${
        selected ? "bg-(--pill-bg) text-(--pill-text) hover:bg-(--pill-hover)" : tint ? TINTED : "text-(--frame-text) hover:bg-(--frame-hover)"
      }`}
    >
      {/* Story 19.5: on the white menu a module's icon is in its own color. On a fill it takes the text's. */}
      <span className={`flex w-5 shrink-0 justify-center ${ink ? "text-(--ink) group-hover:text-inherit group-focus-visible:text-inherit" : ""}`}>
        <Icon size={item.key in LOGO ? 20 : 18} />
      </span>
      {item.label}
      {/* The entry's own two colors, swapped: as readable as its words on every fill, light or dark. */}
      <CountBadge count={count} className={`ml-auto shrink-0 ${selected ? "bg-(--pill-text) text-(--pill-bg)" : `bg-(--frame-text) text-(--frame-bg) ${tint ? "group-hover:bg-(--tint-on) group-hover:text-(--tint) group-focus-visible:bg-(--tint-on) group-focus-visible:text-(--tint)" : ""}`}`} />
    </Link>
  );
}
