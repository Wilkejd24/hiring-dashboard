"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ChurchMark } from "@/app/ui/church-mark";
import Link from "@/app/ui/link";
import { sectionOf } from "./nav-items";

/**
 * The bar above a staff page: the church mark on a phone, candidate search and the user menu. The search belongs to
 * Hiring, so Home has none (story 19.2); from 760px a bar with no search is empty (the menu sits at the sidebar's
 * foot), so it takes no room.
 */
export function TopBar({ search, menu }: { search: ReactNode; menu: ReactNode }) {
  const shown = sectionOf(usePathname()) === "home" ? null : search;
  return (
    <header
      className={`sticky top-0 z-20 flex min-h-14 flex-wrap items-center gap-x-3 border-b border-border bg-surface px-4 min-[760px]:px-8 ${
        shown ? "min-[760px]:min-h-16" : "min-[760px]:min-h-0 min-[760px]:border-0"
      }`}
    >
      <Link href="/" aria-label="Staff portal home" className="mr-auto flex h-14 items-center min-[760px]:hidden">
        <ChurchMark size={32} />
      </Link>
      {shown}
      {menu}
    </header>
  );
}
