"use client";

import Link from "@/app/ui/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, Calendar, Car, ChartPie, ClipboardCheck, House, Inbox, ListChecks, Megaphone, Receipt, Search, Settings, Users } from "@/app/ui/icons";
import { isActive, sectionOf, type NavItem } from "./nav-items";

const ICON = { home: House, hiring: Users, today: Inbox, roles: BriefcaseBusiness, onboarding: ClipboardCheck, receipts: Receipt, mileage: Car, spending: ChartPie, communications: Megaphone, "this-week": ListChecks, "comms-calendar": Calendar, "my-requests": Inbox, settings: Settings } as const;

/**
 * Phone bottom tab bar (E10-REQ-0203, story 19.2): Home, each module and Settings; inside Hiring, Home, Today, Roles,
 * Search and Settings. Each only when the user has it. Onboarding has one page, so it keeps the outer bar; its
 * Checklists and Good to know links are on that page (story 20.2). Inside Receipts: Home, Receipts, Mileage, Spending and
 * Settings (stories 21.3 and 21.5). Inside Communications: Home, This week, Calendar, Requests (story 22.3) and Settings (story 22.1).
 */
export function TabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const inside = sectionOf(pathname) === "hiring";
  const inReceipts = sectionOf(pathname) === "receipts";
  // Reports and Keep in mind are a short row on the Roles page instead.
  // Inside Receipts, its own pages take the place of the other modules (story 21.3).
  const ofReceipts = items.flatMap((i) => (i.key === "receipts" ? [i, ...(i.pages ?? []).filter((p) => p.key === "mileage" || p.key === "spending")] : i.key === "home" || i.key === "settings" ? [i] : []));
  const ofCommunications = items.flatMap((i) => (i.key === "communications" ? (i.pages ?? []) : i.key === "home" || i.key === "settings" ? [i] : []));
  const bar = sectionOf(pathname) === "communications" ? ofCommunications : inReceipts ? ofReceipts : items;
  const shown = bar.flatMap((i) => (!inside ? [i] : i.key === "hiring" ? (i.pages ?? [i]) : i.key === "onboarding" || i.key === "receipts" || i.key === "communications" ? [] : [i])).filter((i): i is NavItem & { key: keyof typeof ICON } => i.key in ICON);
  const tabs = shown.map((i) => ({ key: i.key as string, href: i.href, label: i.key === "communications" ? "Comms" : i.key === "my-requests" ? "Requests" : i.label, Icon: ICON[i.key], active: isActive(i, pathname) && !(inReceipts && i.key === "receipts" && /^\/receipts\/(mileage|spending)/.test(pathname)) }));
  if (inside && items.some((i) => i.key === "hiring")) {
    const settings = tabs.findIndex((t) => t.key === "settings");
    tabs.splice(settings < 0 ? tabs.length : settings, 0, { key: "search", href: "/search", label: "Search", Icon: Search, active: pathname === "/search" || pathname.startsWith("/search/") });
  }
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] min-[760px]:hidden"
    >
      <ul className="flex h-16">
        {tabs.map(({ key, href, label, Icon, active }) => (
          <li key={key} className="flex-1">
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold whitespace-nowrap max-[359px]:text-[10px] no-underline hover:no-underline ${
                active ? "text-accent" : "text-text-muted"
              }`}
            >
              <span className={`flex h-7 w-9 items-center justify-center rounded-(--radius) ${active ? "bg-accent-soft" : ""}`}>
                <Icon size={20} />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
