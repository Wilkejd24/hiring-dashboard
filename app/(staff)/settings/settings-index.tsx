"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronRight, Search } from "@/app/ui/icons";
import Link from "@/app/ui/link";
import { input } from "@/app/ui/styles";
import type { SettingValue } from "@/src/access/settings-values";
import { SECTION_COLORS } from "../module-colors";
import { ICON } from "../sidebar";
import { matchesSetting, SETTINGS_GROUPS, type Setting } from "./list";

type Row = Pick<Setting, "group" | "href" | "name" | "line" | "words"> & { value?: SettingValue };

/** Story 19.7: the rows of the Settings page, narrowed as one types. Enter opens the only one left. */
export function SettingsIndex({ settings }: { settings: Row[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const found = settings.filter((s) => matchesSetting(s, query));
  return (
    <>
      <form
        role="search"
        className="relative"
        onSubmit={(e) => {
          e.preventDefault();
          if (found.length === 1) router.push(found[0]!.href);
        }}
      >
        <span className="pointer-events-none absolute top-1/2 left-3.5 flex -translate-y-1/2 text-text-muted">
          <Search size={18} />
        </span>
        <input type="search" aria-label="Find a setting" placeholder="Find a setting" className={`${input} min-h-12 w-full pl-11 text-base`} value={query} onChange={(e) => setQuery(e.target.value)} />
      </form>
      <p role="status" className={found.length ? "sr-only" : "m-0 py-3 text-base text-text-muted"}>
        {found.length ? (query.trim() ? `${found.length} found` : "") : `No setting called “${query.trim()}”.`}
      </p>
      <div className="min-[900px]:columns-2 min-[900px]:gap-6">
        {SETTINGS_GROUPS.map((group) => {
          const rows = found.filter((s) => s.group === group.key);
          if (rows.length === 0) return null;
          const section = group.key === "portal" ? "settings" : group.key;
          const Icon = ICON[section];
          // The module's fill, as its menu has it (Wheat with charcoal text for Onboarding); the portal's is charcoal.
          const { accent, frame } = SECTION_COLORS[section];
          return (
            <section key={group.key} aria-labelledby={`settings-${group.key}`} className="mb-6 break-inside-avoid overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card" data-testid="settings-group">
              <h2 id={`settings-${group.key}`} className="m-0 flex items-center gap-2.5 px-4 py-3 text-base" style={{ backgroundColor: frame?.fill ?? accent, color: frame?.onFill ?? "#FFFFFF" }}>
                <Icon size={18} />
                {group.title}
              </h2>
              <ul className="m-0 list-none divide-y divide-divider p-0">
                {rows.map((s) => (
                  <li key={s.href}>
                    <Link href={s.href} className="flex min-h-13 items-center gap-3 px-4 py-2.5 text-text no-underline hover:bg-surface-subtle hover:no-underline" data-testid="settings-row">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-semibold">{s.name}</span>
                        {s.line ? <span className="text-sm text-text-muted">{s.line}</span> : null}
                      </span>
                      {s.value ? <span className={`shrink-0 text-sm font-semibold tabular-nums ${s.value.warn ? "text-warning-text" : "text-text-muted"}`}>{s.value.text}</span> : null}
                      <span className="flex shrink-0 text-text-muted">
                        <ChevronRight size={18} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </>
  );
}
