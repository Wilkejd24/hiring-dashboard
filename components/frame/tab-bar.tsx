"use client";

import Link from "@/components/controls/link";
import { usePageChange } from "@/components/page-changes/page-change";
import { usePathname } from "next/navigation";
import { BookOpen, BriefcaseBusiness, Calendar, Car, ChartPie, Inbox, List, ListChecks, LOGO, Plus, Search, Users } from "@/components/icons/icons";
import { AddReceipt, quickAdd } from "@/components/receipts/add-receipt";
import { countLabel, countOf } from "@/components/menu/menu-count";
import { CountBadge, useMenuCounts } from "@/components/menu/menu-counts";
import { useFramePath, useOnePress } from "@/components/page-changes/frame-path";
import { isActive, isPractice, sectionOf, type NavItem, type NavKey } from "@/components/menu/nav-items";
import { outerTabs } from "@/components/menu/outer-tabs";

const ICON = { home: LOGO.home, hiring: LOGO.hiring, today: Inbox, roles: BriefcaseBusiness, onboarding: LOGO.onboarding, "new-hires": Users, checklists: List, "good-to-know": BookOpen, receipts: LOGO.receipts, mileage: Car, spending: ChartPie, communications: LOGO.communications, "this-week": ListChecks, "comms-calendar": Calendar, "my-requests": Inbox } as const;

/** The pages each module's bar holds, in order. A page not named here stays in the laptop menu only. */
const PAGES = {
  hiring: ["today", "roles"],
  onboarding: ["new-hires", "checklists", "good-to-know"],
  receipts: ["spending", "mileage"],
  communications: ["this-week", "comms-calendar", "my-requests"],
} as const satisfies Record<string, readonly NavKey[]>;

const SHORT: Partial<Record<NavKey, string>> = { communications: "Comms" };

/** The pages in the phone's bar for a section. */
export function barFor(items: NavItem[], section: ReturnType<typeof sectionOf>): NavItem[] {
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
  // Story 19.12: the bar is already that of the section pressed for, and the pressed tab has its selected look;
  // `aria-current` stays with the page on screen.
  const change = usePageChange();
  const to = change.to?.split(/[?#]/)[0];
  const framed = useFramePath();
  const section = sectionOf(framed);
  const counts = useMenuCounts();
  const onePress = useOnePress();
  const shown = barFor(items, section).filter((i): i is NavItem & { key: keyof typeof ICON } => i.key in ICON);
  const inReceipts = section === "receipts" && shown.some((i) => i.key === "receipts");
  // Story 19.8: inside Receipts its own tab counts only what has no tab of its own (My receipts, Finance).
  const apart = new Set(shown.map((i) => i.key as NavKey));
  // Finance is reached from My receipts, so Receipts stays marked there.
  const marks = (i: NavItem, path: string) => isActive(i, path) && !(inReceipts && i.key === "receipts" && /^\/receipts\/(mileage|spending)/.test(path));
  const tabs = shown.map((i) => ({
    count: countOf(i, counts, i.key === section ? apart : undefined),
    key: i.key as string,
    href: i.href,
    label: i.short ?? SHORT[i.key] ?? i.label,
    Icon: ICON[i.key],
    current: marks(i, pathname),
    active: marks(i, framed),
  }));
  if (section === "hiring" && items.some((i) => i.key === "hiring")) {
    tabs.push({ count: 0, key: "search", href: "/search", label: "Search", Icon: Search, current: pathname === "/search" || pathname.startsWith("/search/"), active: framed === "/search" || framed.startsWith("/search/") });
  }
  // Only a press on one of these tabs moves the mark: a link inside the page leaves it where it is.
  const pressed = tabs.find((t) => t.href === to);
  // The pressed tab may not be in the new bar. It stays, unseen, so its link can still say when the page is there.
  const gone = barFor(items, sectionOf(pathname)).filter((i) => i.href === to && !shown.some((s) => s.key === i.key));
  // The + has a fifth of the bar in the very middle; each side shares its two fifths, however many tabs it has.
  const left = inReceipts ? Math.ceil(tabs.length / 2) : 0;
  const basis = (at: number) => (inReceipts ? { flex: `0 0 ${40 / (at < left ? left : tabs.length - left)}%` } : undefined);
  return (
    <>
      <nav data-frame onClickCapture={onePress} aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 border-t border-border ui-glass pb-[env(safe-area-inset-bottom)] min-[760px]:hidden">
        <ul className="flex h-16">
          {inReceipts ? <li aria-hidden="true" className="order-2 basis-1/5" /> : null}
          {/* One list, so that a tab keeps its link when it goes out of sight. */}
          {[...tabs.map(({ key, href, label, Icon, active, current, count }, at) => {
            const selected = pressed ? href === pressed.href : active;
            return (
            <li key={key} style={basis(at)} className={`min-w-0 flex-1 ${inReceipts && at >= left ? "order-3" : "order-1"}`}>
              <Link
                href={href}
                aria-current={current ? "page" : undefined}
                data-pressed={pressed?.href === href || undefined}
                aria-label={countLabel(label, count)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold whitespace-nowrap max-[359px]:text-[10px] no-underline hover:no-underline ${
                  selected ? "font-bold text-text" : "text-[color-mix(in_srgb,var(--text-muted)_50%,var(--text))]"
                }`}
              >
                <span className={`relative flex h-7 w-11 items-center justify-center rounded-(--radius) ${selected ? "bg-(--tab-pill-bg) text-(--tab-pill-text)" : ""}`}>
                  <Icon size={key in LOGO ? 22 : 20} />
                  <CountBadge count={count} className="absolute -top-1.5 left-6 bg-(--tab-pill-bg) text-(--tab-pill-text) ring-2 ring-surface" />
                </span>
                {label}
                {gone.length && selected && change.waiting ? <span aria-hidden="true" data-testid="link-working" className="ui-working" /> : null}
              </Link>
            </li>
            );
          }), ...gone.map((i) => (
            <li key={i.key} hidden>
              <Link href={i.href}>{i.label}</Link>
            </li>
          ))]}
        </ul>
      </nav>
      {/* Story 19.10: practice draws its own +, so this one can never add a real receipt there. */}
      {inReceipts && !isPractice(framed) ? (
        // Outside the bar's element, so its sheet has the module's colors; it sits over the bar's empty middle.
        // Until the page is there its sheet would open over another page, so it cannot be pressed yet.
        <div key="add" inert={sectionOf(pathname) !== section} className="contents">
          <AddReceipt
            userId={userId}
            ids="quick"
            trip={tabs.some((t) => t.key === "mileage") ? "/receipts/mileage/new" : undefined}
            ariaLabel="Add a receipt or trip"
            className={quickAdd}
            label={<Plus size={26} />}
          />
        </div>
      ) : null}
    </>
  );
}
