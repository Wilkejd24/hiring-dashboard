"use client";

import Link from "@/app/ui/link";
import { usePathname } from "next/navigation";

export type SettingsTab = { href: string; label: string };

/**
 * E07-REQ-101. The Settings tabs, filtered by permission on the server. They
 * wrap onto more lines when they need to, so none is hidden off the side.
 */
export function SettingsTabs({ tabs }: { tabs: SettingsTab[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Settings">
      <ul className="flex flex-wrap gap-1 border-b border-border text-sm font-semibold max-[759px]:gap-x-0">
        {tabs.map((t) => {
          const active = pathname === t.href || pathname.startsWith(`${t.href}/`);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={`-mb-px block whitespace-nowrap border-b-2 px-3 py-3 max-[759px]:min-h-11 max-[759px]:px-2.5 ${active ? "border-brand text-text hover:bg-surface-subtle" : "border-transparent text-text-muted hover:text-text"}`}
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
