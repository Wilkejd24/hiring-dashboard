"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BriefcaseBusiness, Inbox, Search, Settings } from "@/app/ui/icons";
import { isActive, type NavItem } from "./nav-items";

const ICON = { "needs-you": Inbox, roles: BriefcaseBusiness, settings: Settings } as const;

/** Phone bottom tab bar (E10-REQ-0203): Needs you, Roles, Search, Settings, each only when the user has it. */
export function TabBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const tabs = [
    ...items.filter((i) => i.key !== "settings").map((i) => ({ key: i.key as string, href: i.href, label: i.label, Icon: ICON[i.key], active: isActive(i, pathname) })),
    { key: "search", href: "/search", label: "Search", Icon: Search, active: pathname === "/search" || pathname.startsWith("/search/") },
    ...items.filter((i) => i.key === "settings").map((i) => ({ key: i.key as string, href: i.href, label: i.label, Icon: ICON[i.key], active: isActive(i, pathname) })),
  ];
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
              className={`flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold no-underline transition-colors duration-[120ms] hover:no-underline ${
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
