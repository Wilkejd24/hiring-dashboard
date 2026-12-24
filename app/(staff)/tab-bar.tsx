"use client";

import Link from "@/app/ui/link";
import { usePathname } from "next/navigation";
import { BookOpen, BriefcaseBusiness, Calendar, Car, ChartPie, ClipboardCheck, House, Inbox, List, ListChecks, ListTodo, Megaphone, Plus, Receipt, Search, Users } from "@/app/ui/icons";
import { AddReceipt, quickAdd } from "./receipts/add-receipt";
import { countLabel, countOf } from "./menu-count";
import { CountBadge, useMenuCounts } from "./menu-counts";
import { useGlide } from "./motion";
import { isActive, isPractice, sectionOf, type NavItem, type NavKey } from "./nav-items";
import { outerTabs } from "./outer-tabs";

const ICON = { home: House, hiring: Users, today: Inbox, roles: BriefcaseBusiness, onboarding: ClipboardCheck, "new-hires": Users, checklists: List, "good-to-know": BookOpen, receipts: Receipt, mileage: Car, spending: ChartPie, communications: Megaphone, "this-week": ListChecks, "comms-calendar": Calendar, "comms-todo": ListTodo, "my-requests": Inbox } as const;

/** The pages each module's bar holds, in order. A page not named here stays in the laptop menu only. */
const PAGES = {
  hiring: ["today", "roles"],
  onboarding: ["new-hires", "checklists", "good-to-know"],
  receipts: ["spending", "mileage"],
  communications: ["this-week", "comms-calendar", "comms-todo", "my-requests"],
} as const satisfies Record<string, readonly NavKey[]>;

const SHORT: Partial<Record<NavKey, string>> = { communications: "Comms", "my-requests": "Requests" };

function barFor(items: NavItem[], section: ReturnType<typeof sectionOf>): NavItem[] {
  const outer = outerTabs(items);
  if (section === "home" || section === "settings") return outer;
  const current = items.find((i) => i.key === section);
  if (!current) return outer;
  const pages = PAGES[section].flatMap((key) => (current.pages ?? []).filter((p) => p.key === key));
  // Onboarding has its own bar only for those who can open Checklists and Good to know.
  if (section === "onboarding" && pages.length < 2) return outer;
  const home = outer.filter((i) => i.key === "home");
  // Receipts itself is the module's first tab.
  return section === "receipts" ? [...home, current, ...pages] : [...home, ...pages];
}

/**
 * Phone bottom tab bar (E10-REQ-0203, stories 19.2 and 19.6): outside a module, Home and each module. Inside one, Home
 * and that module's pages: Hiring has Today, Roles and Search; Receipts has Receipts, +, Spending and Mileage, with the
 * + exactly in the middle. The open entry's icon sits on a pill filled with the module's color.
 */
export function TabBar({ items, userId }: { items: NavItem[]; userId: string }) {
  const pathname = usePathname();
  const section = sectionOf(pathname);
  const counts = useMenuCounts();
  const list = useGlide();
  const shown = barFor(items, section).filter((i): i is NavItem & { key: keyof typeof ICON } => i.key in ICON);
  const inReceipts = section === "receipts" && shown.some((i) => i.key === "receipts");
  // Story 19.8: inside Receipts its own tab counts only what has no tab of its own (My receipts, Finance).
  const apart = new Set(shown.map((i) => i.key as NavKey));
  const tabs = shown.map((i) => ({
    count: countOf(i, counts, i.key === section ? apart : undefined),
    key: i.key as string,
    href: i.href,
    label: SHORT[i.key] ?? i.label,
    Icon: ICON[i.key],
    // Finance is reached from My receipts, so Receipts stays marked there.
    active: isActive(i, pathname) && !(inReceipts && i.key === "receipts" && /^\/receipts\/(mileage|spending)/.test(pathname)),
  }));
  if (section === "hiring" && items.some((i) => i.key === "hiring")) {
    tabs.push({ count: 0, key: "search", href: "/search", label: "Search", Icon: Search, active: pathname === "/search" || pathname.startsWith("/search/") });
  }
  // The + has a fifth of the bar in the very middle; each side shares its two fifths, however many tabs it has.
  const left = inReceipts ? Math.ceil(tabs.length / 2) : 0;
  const basis = (at: number) => (inReceipts ? { flex: `0 0 ${40 / (at < left ? left : tabs.length - left)}%` } : undefined);
  return (
    <>
      <nav data-frame aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] min-[760px]:hidden">
        <ul ref={list} className="isolate flex h-16">
          {inReceipts ? <li aria-hidden="true" className="order-2 basis-1/5" /> : null}
          {tabs.map(({ key, href, label, Icon, active, count }, at) => (
            <li key={key} style={basis(at)} className={`min-w-0 flex-1 ${inReceipts && at >= left ? "order-3" : "order-1"}`}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                aria-label={countLabel(label, count)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold whitespace-nowrap max-[359px]:text-[10px] no-underline hover:no-underline ${
                  active ? "font-bold text-text" : "text-text-muted"
                }`}
              >
                <span data-pill={active ? "tab" : undefined} className={`relative flex h-7 w-11 items-center justify-center rounded-(--radius) ${active ? "bg-(--tab-pill-bg) text-(--tab-pill-text)" : ""}`}>
                  <Icon size={20} />
                  <CountBadge count={count} className="absolute -top-1.5 left-6 bg-(--tab-pill-bg) text-(--tab-pill-text) ring-2 ring-surface" />
                </span>
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {/* Story 19.10: practice draws its own +, so this one can never add a real receipt there. */}
      {inReceipts && !isPractice(pathname) ? (
        // Outside the bar's element, so its sheet has the module's colors; it sits over the bar's empty middle.
        <AddReceipt
          key="add"
          userId={userId}
          ids="quick"
          trip={tabs.some((t) => t.key === "mileage") ? "/receipts/mileage/new" : undefined}
          ariaLabel="Add a receipt or trip"
          className={quickAdd}
          label={<Plus size={26} />}
        />
      ) : null}
    </>
  );
}
