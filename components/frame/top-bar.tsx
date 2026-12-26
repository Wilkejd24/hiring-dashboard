"use client";

import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { ChevronLeft, LOGO } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { StaffIcon } from "@/components/icons/staff-icon";
import { useFramePath } from "@/components/page-changes/frame-path";
import { mayLeave } from "@/components/unsaved-work/leaving";
import { SECTION_COLORS } from "@/components/appearance/module-colors";
import { isPractice, sectionOf, type NavItem } from "@/components/menu/nav-items";
import { barFor } from "./tab-bar";

/**
 * Story 19.21: opened from its icon the portal has no browser bar, so no Back. This is it, on every page that is not one
 * of the bar's own; in a browser it is not shown. The first page after opening has nothing behind it: then it goes Home.
 */
function BackButton({ early }: { early: boolean }) {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Back"
      data-testid="app-back"
      onClick={() => {
        // The bar is ahead of the page: a step back would be from the page still on screen.
        if (early || !mayLeave()) return;
        if (window.history.length > 1) router.back();
        else router.push("/");
      }}
      className="-ml-3 hidden size-11 shrink-0 cursor-pointer items-center justify-center rounded-(--radius) text-(--frame-text) hover:bg-(--frame-hover) focus-visible:outline-(--frame-focus) max-[759px]:[@media(display-mode:standalone)]:flex"
    >
      <ChevronLeft size={24} />
    </button>
  );
}

/**
 * The bar above a staff page: on a phone the module's icon and name on the module's color (stories 19.5, 19.6), or the
 * portal's icon on white outside a module; then candidate search, Settings (phones, story 19.6) and the user menu. The
 * search belongs to Hiring, so Home has none (story 19.2); from 760px a bar with no search is empty (the menu sits at
 * the sidebar's foot), so it takes no room.
 */
export function TopBar({ items, search, menu }: { items: NavItem[]; search: ReactNode; menu: ReactNode }) {
  const onScreen = usePathname();
  // Story 19.12: the title and the gear are those of the section pressed for, at once.
  const pathname = useFramePath();
  const section = sectionOf(pathname);
  // Story 19.10: practice has its own bar. The user menu stays at the sidebar's foot on a laptop.
  const practice = isPractice(pathname);
  const searches = (path: string) => sectionOf(path) !== "home" && !isPractice(path) && !!search;
  // From 760px the bar's height stays the page's, so the page on screen never moves before it changes.
  const tall = searches(onScreen);
  const shown = searches(pathname);
  const current = SECTION_COLORS[section].frame ? items.find((i) => i.key === section) : undefined;
  // Search is a tab of Hiring's bar, though not one of its pages.
  const inBar = pathname === "/search" || barFor(items, section).some((i) => i.href === pathname);
  const Logo = LOGO[section];
  const hasSettings = items.some((i) => i.key === "settings");
  // Story 19.7: a module's settings pages belong to their module, and the gear is still marked on them.
  const onSettings = pathname === "/settings" || pathname.startsWith("/settings/");
  return (
    <header
      data-frame
      className={`sticky top-0 z-20 flex min-h-14 flex-wrap pt-[env(safe-area-inset-top)] items-center gap-x-1 border-b border-(--frame-border) bg-(--frame-bg) px-4 min-[760px]:gap-x-3 min-[760px]:border-border min-[760px]:bg-surface min-[760px]:px-8 ${
        tall ? "min-[760px]:min-h-16" : "min-[760px]:min-h-0 min-[760px]:border-0"
      } ${practice ? "max-[759px]:hidden" : ""}`}
    >
      {inBar || practice ? null : <BackButton early={pathname !== onScreen} />}
      <Link
        href="/"
        aria-label={current ? `${current.label}, staff portal home` : "Staff portal home"}
        className="mr-auto flex h-14 min-w-0 items-center gap-2.5 text-(--frame-text) no-underline hover:no-underline focus-visible:-outline-offset-2 focus-visible:outline-(--frame-focus) min-[760px]:hidden"
        data-testid="top-bar-home"
      >
        {current ? (
          <>
            <span className="flex shrink-0">
              <Logo size={22} />
            </span>
            <span className="truncate text-[15px] font-semibold">{current.label}</span>
          </>
        ) : (
          <StaffIcon size={32} />
        )}
      </Link>
      {shown || tall ? <div className={`contents ${shown ? "" : "max-[759px]:hidden"} ${tall ? (shown ? "" : "min-[760px]:invisible") : "min-[760px]:hidden"}`}>{search}</div> : null}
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
          <LOGO.settings size={22} />
        </Link>
      ) : null}
      {menu}
    </header>
  );
}
