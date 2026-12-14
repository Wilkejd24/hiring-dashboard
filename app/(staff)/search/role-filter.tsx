"use client";

import { useId } from "react";
import type { SearchRole } from "@/src/access/search";

/**
 * E02-UX-92: the "In" menu. All roles (the default) or one role; changing it
 * reruns the search. A plain GET form, so it also works before scripts load.
 */
export function RoleFilter({ q, roleId, roles }: { q: string; roleId: string | null; roles: SearchRole[] }) {
  const id = useId();
  return (
    <form action="/search" method="get" className="flex items-center gap-2" data-testid="search-role-filter">
      <input type="hidden" name="q" value={q} />
      <label htmlFor={id} className="eyebrow">
        In
      </label>
      <select
        id={id}
        name="role"
        defaultValue={roleId ?? ""}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-md border border-[#cfc4ad] bg-white px-3 py-2 text-base text-charcoal"
      >
        <option value="">All roles</option>
        {roles.map((r) => (
          <option key={r.id} value={r.id}>
            {r.title}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" className="rounded-md border border-charcoal bg-white px-3 py-1.5 text-sm font-semibold text-charcoal">
          Search
        </button>
      </noscript>
    </form>
  );
}
