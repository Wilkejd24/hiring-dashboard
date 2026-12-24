"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ChurchMark } from "@/app/ui/church-mark";
import Link from "@/app/ui/link";
import { moduleAccent } from "./module-colors";
import { sectionOf, type NavItem } from "./nav-items";
import { ICON } from "./sidebar";

/**
 * The bar above a staff page: on a phone the module's icon and name, or the church mark outside a module (story 19.5),
 * then candidate search and the user menu. The search belongs to Hiring, so Home has none (story 19.2); from 760px a
 * bar with no search is empty (the menu sits at the sidebar's foot), so it takes no room.
 */
export function TopBar({ items, search, menu }: { items: NavItem[]; search: ReactNode; menu: ReactNode }) {
  const section = sectionOf(usePathname());
  const shown = section === "home" ? null : search;
  const current = items.find((i) => i.key === section && moduleAccent(i.key));
  // The drawing's name for Receipts here; the menus keep their own words.
  const name = current?.key === "receipts" ? "Receipts & mileage" : current?.label;
  const Icon = current ? ICON[current.key] : null;
  return (
    <header
      data-frame
      className={`sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-x-3 border-b border-border bg-surface px-4 min-[760px]:px-8 ${
        shown ? "min-[760px]:min-h-16" : "min-[760px]:min-h-0 min-[760px]:border-0"
      }`}
    >
      <Link
        href="/"
        aria-label={name ? `${name}, staff portal home` : "Staff portal home"}
        className="mr-auto flex h-14 min-w-0 items-center gap-2.5 text-text no-underline hover:no-underline min-[760px]:hidden"
        data-testid="top-bar-home"
      >
        {current && Icon ? (
          <>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-(--radius) text-white" style={{ backgroundColor: moduleAccent(current.key) }}>
              <Icon size={18} />
            </span>
            <span className="truncate text-sm font-semibold">{name}</span>
          </>
        ) : (
          <ChurchMark size={32} />
        )}
      </Link>
      {shown}
      {menu}
    </header>
  );
}
