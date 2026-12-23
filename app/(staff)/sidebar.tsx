"use client";

import Link from "@/app/ui/link";
import { ChurchMark } from "@/app/ui/church-mark";
import { usePathname } from "next/navigation";
import { Bookmark, BriefcaseBusiness, ChartColumn, ExternalLink, House, Inbox, Settings } from "@/app/ui/icons";
import { isActive, type NavItem } from "./nav-items";

const ICON = { home: House, "needs-you": Inbox, roles: BriefcaseBusiness, reports: ChartColumn, "keep-in-mind": Bookmark, settings: Settings } as const;

/** Laptop sidebar (E10-REQ-0201). The user menu is rendered by the top bar and pinned to this column's foot. */
export function Sidebar({ items, hiring }: { items: NavItem[]; hiring: boolean }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-[232px] shrink-0 flex-col border-r border-border bg-surface min-[760px]:flex">
      <Link href="/" className="flex items-center gap-2.5 px-4 py-4 text-text no-underline hover:bg-surface-sunken hover:no-underline">
        <ChurchMark />
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-semibold">{hiring ? "Hiring" : "Home"}</span>
          <span className="text-xs font-semibold text-text-muted">Christ Community Church</span>
        </span>
      </Link>
      <nav aria-label="Main" className="px-3">
        <ul className="flex flex-col gap-0.5">
          {items.map((item) => {
            const active = isActive(item, pathname);
            const Icon = ICON[item.key];
            return (
              <li key={item.key}>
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
              </li>
            );
          })}
        </ul>
      </nav>
      {hiring ? (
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
