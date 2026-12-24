"use client";

import Link from "@/app/ui/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, Calendar, Car, ChartPie, ClipboardCheck, House, Inbox, ListChecks, ListTodo, Megaphone, Plus, Receipt, Search, Settings, Users, Wallet } from "@/app/ui/icons";
import { AddReceipt } from "./receipts/add-receipt";
import { isActive, sectionOf, type NavItem } from "./nav-items";

const ICON = { home: House, hiring: Users, today: Inbox, roles: BriefcaseBusiness, onboarding: ClipboardCheck, receipts: Receipt, mileage: Car, spending: ChartPie, finance: Wallet, communications: Megaphone, "this-week": ListChecks, "comms-calendar": Calendar, "comms-todo": ListTodo, "my-requests": Inbox, settings: Settings } as const;

/**
 * Phone bottom tab bar (E10-REQ-0203, story 19.2): Home, each module and Settings; inside Hiring, Home, Today, Roles,
 * Search and Settings. Each only when the user has it. Onboarding has one page, so it keeps the outer bar; its
 * Checklists and Good to know links are on that page (story 20.2). Inside Receipts: Home, Receipts, +, Spending, Mileage,
 * Finance (for finance) and Settings (stories 21.3 to 21.5, and the old app's bar). Inside Communications: Home, This week,
 * Calendar, To do, Requests and Settings (stories 22.1 to 22.3).
 */
export function TabBar({ items, userId }: { items: NavItem[]; userId: string }) {
  const pathname = usePathname();
  const inside = sectionOf(pathname) === "hiring";
  const inReceipts = sectionOf(pathname) === "receipts";
  // Reports and Keep in mind are a short row on the Roles page instead.
  // Inside Receipts, its own pages take the place of the other modules (story 21.3).
  // In the old app's order, with its + in the middle: Home, Receipts, +, Spending, Mileage; then Finance.
  const ofReceipts = items.flatMap((i) => (i.key === "receipts" ? [i, ...["spending", "mileage", "finance"].flatMap((key) => (i.pages ?? []).filter((p) => p.key === key))] : i.key === "home" || i.key === "settings" ? [i] : []));
  const ofCommunications = items.flatMap((i) => (i.key === "communications" ? (i.pages ?? []) : i.key === "home" || i.key === "settings" ? [i] : []));
  const bar = sectionOf(pathname) === "communications" ? ofCommunications : inReceipts ? ofReceipts : items;
  const shown = bar.flatMap((i) => (!inside ? [i] : i.key === "hiring" ? (i.pages ?? [i]) : i.key === "onboarding" || i.key === "receipts" || i.key === "communications" ? [] : [i])).filter((i): i is NavItem & { key: keyof typeof ICON } => i.key in ICON);
  const tabs = shown.map((i) => ({ key: i.key as string, href: i.href, label: i.key === "communications" ? "Comms" : i.key === "my-requests" ? "Requests" : i.label, Icon: ICON[i.key], active: isActive(i, pathname) && !(inReceipts && i.key === "receipts" && /^\/receipts\/(mileage|spending|finance)/.test(pathname)) }));
  if (inside && items.some((i) => i.key === "hiring")) {
    const settings = tabs.findIndex((t) => t.key === "settings");
    tabs.splice(settings < 0 ? tabs.length : settings, 0, { key: "search", href: "/search", label: "Search", Icon: Search, active: pathname === "/search" || pathname.startsWith("/search/") });
  }
  const addAt = inReceipts ? tabs.findIndex((t) => t.key === "receipts") + 1 : 0;
  const slots = tabs.length + (addAt ? 1 : 0);
  return (
    <>
    <nav
      data-frame
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] min-[760px]:hidden"
    >
      <ul className="flex h-16">
        {addAt ? <li aria-hidden="true" className="order-2 flex-1" /> : null}
        {tabs.map(({ key, href, label, Icon, active }, at) => (
          <li key={key} className={`flex-1 ${addAt && at === addAt ? "order-3" : at > addAt && addAt ? "order-4" : "order-1"}`}>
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
    {addAt ? (
      // Outside the bar's element, so its sheet has the module's colors; it sits over the bar's empty slot.
      <AddReceipt
        key="add"
        userId={userId}
        ids="quick"
        trip={tabs.some((t) => t.key === "mileage") ? "/receipts/mileage/new" : undefined}
        ariaLabel="Add a receipt or trip"
        style={{ left: `${((addAt + 0.5) / slots) * 100}%` }}
        className="fixed bottom-[calc(18px+env(safe-area-inset-bottom))] z-30 grid size-15 -translate-x-1/2 place-items-center rounded-full border-4 border-surface bg-accent text-white shadow-pop hover:bg-accent-hover min-[760px]:hidden"
        label={<Plus size={26} />}
      />
    ) : null}
    </>
  );
}
