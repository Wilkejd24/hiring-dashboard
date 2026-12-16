"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export type SettingsTab = { href: string; label: string };

/**
 * E07-REQ-101. The Settings tabs, filtered by permission on the server. Below
 * 760px the row scrolls sideways when it does not fit and keeps the current
 * tab in view.
 */
export function SettingsTabs({ tabs }: { tabs: SettingsTab[] }) {
  const pathname = usePathname();
  const current = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    const el = current.current;
    // Scroll the tab row itself, never the page.
    if (el?.parentElement) el.parentElement.scrollLeft = Math.max(0, el.offsetLeft - 16);
  }, [pathname]);
  return (
    <nav aria-label="Settings" className="-mx-4 overflow-x-auto px-4 min-[760px]:mx-0 min-[760px]:px-0">
      <ul className="flex min-w-max gap-1 border-b border-border text-sm font-semibold">
        {tabs.map((t) => {
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <li key={t.href}>
              <Link
                ref={active ? current : undefined}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px block whitespace-nowrap border-b-2 px-4 py-3 max-[759px]:min-h-11 ${active ? "border-brand text-text" : "border-transparent text-text-muted hover:text-text"}`}
              >
                {t.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
