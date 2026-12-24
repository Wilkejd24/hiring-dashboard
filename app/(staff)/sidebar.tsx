"use client";

import Link from "@/app/ui/link";
import { ChurchMark } from "@/app/ui/church-mark";
import { usePathname } from "next/navigation";
import { Bookmark, BookOpen, BriefcaseBusiness, Calendar, Car, ChartColumn, ChartPie, ClipboardCheck, ExternalLink, House, Inbox, List, ListChecks, Megaphone, Receipt, Settings, Users } from "@/app/ui/icons";
import { isActive, sectionOf, type NavItem } from "./nav-items";

const ICON = { home: House, hiring: Users, today: Inbox, roles: BriefcaseBusiness, reports: ChartColumn, "keep-in-mind": Bookmark, onboarding: ClipboardCheck, receipts: Receipt, "my-receipts": Receipt, mileage: Car, spending: ChartPie, communications: Megaphone, "this-week": ListChecks, "comms-calendar": Calendar, "new-hires": Users, checklists: List, "good-to-know": BookOpen, settings: Settings } as const;

/** Laptop sidebar (E10-REQ-0201). The user menu is rendered by the top bar and pinned to this column's foot. */
export function Sidebar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  // Story 19.2: a module's pages show under it while one of them is open.
  const section = sectionOf(pathname);
  const inHiring = section === "hiring" && items.some((i) => i.key === "hiring");
  return (
    <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-border bg-surface min-[760px]:flex">
      <Link href="/" className="flex items-center gap-2.5 px-4 py-4 text-text no-underline hover:bg-surface-sunken hover:no-underline">
        <ChurchMark />
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold">Christ Community</span>
          <span className="text-xs font-semibold text-text-muted">Staff portal</span>
        </span>
      </Link>
      <nav aria-label="Main" className="px-3">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => (
            <li key={item.key}>
              <Entry item={item} active={item.pages ? false : isActive(item, pathname)} />
              {item.pages && item.key === section ? (
                <ul className="mt-0.5 flex flex-col gap-0.5 pl-4">
                  {item.pages.map((page) => (
                    <li key={page.key}>
                      <Entry item={page} active={isActive(page, pathname)} />
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </nav>
      {inHiring ? (
        <div className="mx-3 mt-3 border-t border-divider pt-3">
          <a
            href="/jobs"
            target="_blank"
            rel="noopener"
            className="flex items-center gap-2.5 rounded-(--radius) px-2.5 py-2 text-sm font-semibold text-text no-underline hover:bg-surface-sunken hover:no-underline"
          >
            <ExternalLink size={18} className="text-text-muted" />
            View job listings<span className="sr-only"> (opens in a new tab)</span>
          </a>
        </div>
      ) : null}
    </aside>
  );
}

function Entry({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = ICON[item.key];
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-(--radius) px-2.5 py-2 text-sm font-semibold no-underline hover:no-underline ${
        active ? "bg-accent-soft text-accent-soft-text hover:bg-surface-sunken" : "text-text hover:bg-surface-sunken"
      }`}
    >
      <Icon size={18} />
      {item.label}
    </Link>
  );
}
