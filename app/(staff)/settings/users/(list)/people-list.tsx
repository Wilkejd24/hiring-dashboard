"use client";

import { useState } from "react";
import { Avatar } from "@/components/display/avatar";
import { chipClass } from "@/components/display/chip";
import { ChevronRight, Search } from "@/components/icons/icons";
import Link from "@/components/controls/link";
import { input } from "@/components/controls/styles";
import type { FullAccess } from "@/data/identity/permissions";
import { moduleAccent } from "@/components/appearance/module-colors";
import { ModuleIcon } from "../fields";
import { isPortalAdmin, levelIndex, MODULE_LEVELS } from "../module-levels";

export type ListedPerson = { id: string; name: string; email: string; active: boolean; access: FullAccess };

const COLUMNS = "min-[960px]:grid-cols-[minmax(0,1.7fr)_repeat(4,minmax(0,1fr))_20px]";
const CARD = "overflow-hidden rounded-(--radius-lg) border border-border bg-surface shadow-card";

export function PeopleList({ people }: { people: ListedPerson[] }) {
  const [find, setFind] = useState("");
  const words = find.trim().toLowerCase();
  const shown = words ? people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(words)) : people;
  const active = shown.filter((p) => p.active);
  const inactive = shown.filter((p) => !p.active);
  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
        <input type="search" aria-label="Find a person" placeholder="Find a person" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} className={`${input} min-h-11 pl-10`} />
      </div>
      {active.length ? <Rows people={active} label="People" /> : null}
      {inactive.length ? (
        // Someone looked for by name is shown, not folded away.
        <details key={words ? "found" : "all"} open={!!words} className="group" data-testid="inactive-people">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-text-muted hover:text-text [&::-webkit-details-marker]:hidden">
            <ChevronRight size={16} className="group-open:rotate-90" />
            {inactive.length === 1 ? "1 inactive person" : `${inactive.length} inactive people`}
          </summary>
          <Rows people={inactive} label="Inactive people" />
        </details>
      ) : null}
      <p role="status" className={shown.length ? "sr-only" : "text-base"}>
        {shown.length ? "" : `Nobody here matches “${find.trim()}”.`}
      </p>
    </div>
  );
}

function Rows({ people, label }: { people: ListedPerson[]; label: string }) {
  return (
    <div className={CARD}>
      <div aria-hidden="true" className={`hidden gap-3 bg-surface-subtle px-5 py-2.5 text-[13px] font-semibold text-text-muted min-[960px]:grid ${COLUMNS}`}>
        <span>Name</span>
        {MODULE_LEVELS.map((m) => (
          <span key={m.key} className="inline-flex items-center gap-1.5">
            <ModuleIcon module={m.key} />
            {m.title}
          </span>
        ))}
      </div>
      <ul aria-label={label} className="m-0 list-none divide-y divide-divider p-0 min-[960px]:border-t min-[960px]:border-divider">
        {people.map((p) => (
          <li key={p.id} data-testid="user-row">
            <Link
              href={`/settings/users/${p.id}`}
              className={`grid grid-cols-[minmax(0,1fr)_20px] items-center gap-x-3 px-4 py-3 text-text no-underline hover:bg-surface-subtle hover:no-underline min-[960px]:px-5 min-[960px]:py-2.5 ${COLUMNS}`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Avatar name={p.name} id={p.id} />
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold [overflow-wrap:anywhere]">{p.name}</span>
                  <span className="text-[13px] font-medium text-text-muted [overflow-wrap:anywhere]">{p.email}</span>
                </span>
              </span>
              <Levels access={p.access} />
              <ChevronRight size={18} className="text-text-faint max-[959px]:col-start-2 max-[959px]:row-start-1" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Levels({ access }: { access: FullAccess }) {
  const wrap = "max-[959px]:col-span-2 max-[959px]:mt-1.5 max-[959px]:pl-11";
  if (isPortalAdmin(access)) {
    return (
      <span className={`${wrap} flex items-center gap-2 text-[13px] font-medium text-text-muted min-[960px]:col-span-4`}>
        <span className={`${chipClass()} bg-accent! text-on-accent!`}>Portal admin</span> Everything
      </span>
    );
  }
  const levels = MODULE_LEVELS.map((m) => ({ m, at: levelIndex(m, access) }));
  return (
    <span className={`${wrap} flex flex-wrap gap-x-3 gap-y-1.5 min-[960px]:contents`}>
      {levels.every((l) => l.at === 0) ? <span className="text-[13px] font-medium text-text-muted min-[960px]:hidden">Nothing turned on</span> : null}
      {levels.map(({ m, at }) => (
        <span key={m.key} className={`items-center gap-1.5 text-[13px] font-semibold min-[960px]:inline-flex ${at ? "inline-flex" : "hidden"}`}>
          <span className="min-[960px]:hidden">
            <ModuleIcon module={m.key} size={15} />
          </span>
          <span className="sr-only">{m.title}: </span>
          {at ? (
            <>
              <span className="min-[960px]:hidden">{m.levels[at]!.label}</span>
              <span
                className={`${chipClass()} max-[959px]:hidden!`}
                style={at === 2 ? { background: `color-mix(in srgb, ${moduleAccent(m.key)} 16%, var(--surface))`, color: "var(--text)" } : undefined}
              >
                {m.levels[at]!.label}
              </span>
            </>
          ) : (
            <span className="font-medium text-text-muted">Off</span>
          )}
        </span>
      ))}
    </span>
  );
}
