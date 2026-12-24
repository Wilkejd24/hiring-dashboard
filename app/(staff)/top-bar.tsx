"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ChurchMark } from "@/app/ui/church-mark";
import { Settings } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { SECTION_COLORS } from "./module-colors";
import { isPractice, sectionOf, type NavItem } from "./nav-items";
import { ICON } from "./sidebar";

/**
 * The bar above a staff page: on a phone the module's icon and name on the module's color (stories 19.5, 19.6), or the
 * church mark on white outside a module; then candidate search, Settings (phones, story 19.6) and the user menu. The
 * search belongs to Hiring, so Home has none (story 19.2); from 760px a bar with no search is empty (the menu sits at
 * the sidebar's foot), so it takes no room.
 */
export function TopBar({ items, search, menu }: { items: NavItem[]; search: ReactNode; menu: ReactNode }) {
  const pathname = usePathname();
  const section = sectionOf(pathname);
  // Story 19.10: practice has its own bar. The user menu stays at the sidebar's foot on a laptop.
  const practice = isPractice(pathname);
  const shown = section === "home" || practice ? null : search;
  const current = SECTION_COLORS[section].frame ? items.find((i) => i.key === section) : undefined;
  const Icon = current ? ICON[current.key] : null;
  const hasSettings = items.some((i) => i.key === "settings");
  // Story 19.7: a module's settings pages belong to their module, and the gear is still marked on them.
  const onSettings = pathname === "/settings" || pathname.startsWith("/settings/");
  return (
    <header
      data-frame
      className={`sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-x-1 border-b border-(--frame-border) bg-(--frame-bg) px-4 min-[760px]:gap-x-3 min-[760px]:border-border min-[760px]:bg-surface min-[760px]:px-8 ${
        shown ? "min-[760px]:min-h-16" : "min-[760px]:min-h-0 min-[760px]:border-0"
      } ${practice ? "max-[759px]:hidden" : ""}`}
    >
      <Link
        href="/"
        aria-label={current ? `${current.label}, staff portal home` : "Staff portal home"}
        className="mr-auto flex h-14 min-w-0 items-center gap-2.5 text-(--frame-text) no-underline hover:no-underline focus-visible:-outline-offset-2 focus-visible:outline-(--frame-focus) min-[760px]:hidden"
        data-testid="top-bar-home"
      >
        {current && Icon ? (
          <>
            <span className="flex shrink-0">
              <Icon size={20} />
            </span>
            <span className="truncate text-[15px] font-semibold">{current.label}</span>
          </>
        ) : (
          <ChurchMark size={32} />
        )}
      </Link>
      {shown}
      {hasSettings ? (
        <Link
          href="/settings"
          aria-label="Settings"
          aria-current={onSettings ? "page" : undefined}
          data-testid="top-bar-settings"
          className={`flex size-11 shrink-0 items-center justify-center rounded-(--radius) no-underline hover:no-underline focus-visible:outline-(--frame-focus) min-[760px]:hidden ${
            onSettings ? "bg-(--pill-bg) text-(--pill-text) hover:bg-(--pill-hover)" : "text-(--frame-text) hover:bg-(--frame-hover)"
          }`}
        >
          <Settings size={20} />
        </Link>
      ) : null}
      {menu}
    </header>
  );
}
