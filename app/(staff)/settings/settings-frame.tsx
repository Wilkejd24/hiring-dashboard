"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ChevronLeft } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { currentSetting, SETTINGS_GROUPS, settingsGroupOf, type Setting } from "@/components/menu/settings-list";

/**
 * Story 19.7: around every settings page, "‹ All settings" and, for a module's pages, its title and the short list of
 * that module's settings: beside the page on a laptop, wrapped above it on a phone. `settings` holds only what the
 * viewer may open.
 */
export function SettingsFrame({ settings, children }: { settings: Pick<Setting, "group" | "href" | "name">[]; children: ReactNode }) {
  const pathname = usePathname();
  const key = settingsGroupOf(pathname);
  if (!key) return <>{children}</>;
  // Not theirs: the page refuses, and there is nothing to list.
  const mine = key === "portal" ? [] : settings.filter((s) => s.group === key);
  const current = currentSetting(mine, pathname);
  const title = `${SETTINGS_GROUPS.find((g) => g.key === key)!.title} settings`;
  return (
    <div data-pages className="flex flex-col gap-4">
      {/* One person's page and Add people lead back to People themselves. */}
      {pathname.startsWith("/settings/users/") ? null : (
        <Link href="/settings" className="inline-flex min-h-11 items-center gap-1 self-start text-sm font-semibold text-accent no-underline hover:underline">
          <ChevronLeft size={16} />
          All settings
        </Link>
      )}
      {mine.length === 0 ? (
        children
      ) : (
        <>
          <h1>{title}</h1>
          <div className="flex flex-col gap-4 min-[900px]:grid min-[900px]:grid-cols-[200px_minmax(0,1fr)] min-[900px]:items-start min-[900px]:gap-8">
            <nav aria-label={title}>
              <ul className="m-0 flex list-none flex-wrap gap-1 p-0 min-[900px]:flex-col">
                {mine.map((s) => (
                  <li key={s.href}>
                    <Link
                      href={s.href}
                      aria-current={s === current ? "page" : undefined}
                      className={`flex min-h-11 items-center rounded-(--radius) px-3 py-2 text-sm font-semibold no-underline hover:no-underline ${
                        s === current ? "bg-accent-soft text-accent-soft-text hover:bg-[color-mix(in_srgb,var(--accent-soft),var(--accent)_8%)]" : "text-text hover:bg-surface-sunken max-[899px]:border max-[899px]:border-border max-[899px]:bg-surface"
                      }`}
                    >
                      {s.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div data-pages className="min-w-0">{children}</div>
          </div>
        </>
      )}
    </div>
  );
}
