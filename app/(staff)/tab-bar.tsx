"use client";

import Link from "@/app/ui/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, Car, ChartPie, ClipboardCheck, House, Inbox, Receipt, Search, Settings, Users } from "@/app/ui/icons";
import { isActive, sectionOf, type NavItem } from "./nav-items";

const ICON = { home: House, hiring: Users, today: Inbox, roles: BriefcaseBusiness, onboarding: ClipboardCheck, receipts: Receipt, "my-receipts": Receipt, mileage: Car, spending: ChartPie, settings: Settings } as const;

/**
 * Phone bottom tab bar (E10-REQ-0203, story 19.2): Home, each module and Settings; inside Hiring, Home, Today, Roles,
 * Search and Settings. Each only when the user has it. Onboarding has one page, so it keeps the outer bar; its
 * Checklists and Good to know links are on that page (story 20.2). Inside the receipt module, once it has more than one
 * page, Home, its pages and Settings (story 21.2).
 */
export function TabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const inside = sectionOf(pathname) === "hiring";
  // Reports and Keep in mind are a short row on the Roles page instead.
  const receiptPages = sectionOf(pathname) === "receipts" ? (items.find((i) => i.key === "receipts")?.pages ?? []) : [];
  const inReceipts = receiptPages.length > 1;
  const outer = (i: NavItem): NavItem[] => {
    if (inside) return i.key === "hiring" ? (i.pages ?? [i]) : i.key === "onboarding" || i.key === "receipts" ? [] : [i];
    if (!inReceipts) return [i];
    // The first page is called by the module's name on the phone.
    if (i.key === "receipts") return receiptPages.map((page) => (page.key === "my-receipts" ? { ...page, label: i.label } : page));
    return i.key === "home" || i.key === "settings" ? [i] : [];
  };
  const shown = items.flatMap(outer).filter((i): i is NavItem & { key: keyof typeof ICON } => i.key in ICON);
  const tabs = shown.map((i) => ({ key: i.key as string, href: i.href, label: i.label, Icon: ICON[i.key], active: isActive(i, pathname) }));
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
              className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold no-underline hover:no-underline ${
                active ? "text-accent" : "text-text-muted"
              }`}
            >
              <Icon size={20} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
