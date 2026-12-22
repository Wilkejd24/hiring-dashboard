"use client";

import { useId, useState } from "react";
import { button } from "@/app/ui/styles";
import Link from "@/app/ui/link";
import type { TodayData } from "@/src/access/today";
import { useTodayDialogs } from "./dialogs";
import { actionClass } from "./looks";

/** "Taylor, Quinn, Parker and Skyler", or with "and 3 others" past four. */
function names(rows: TodayData["quiet"]): string {
  const first = rows.map((r) => r.name.split(/\s+/)[0]!);
  if (first.length === 1) return first[0]!;
  if (first.length > 4) return `${first.slice(0, 3).join(", ")} and ${first.length - 3} others`;
  return `${first.slice(0, -1).join(", ")} and ${first.at(-1)}`;
}

/** People not contacted in 14 days or more: one line; "Catch up" opens the list with Message on each. */
export function QuietLine({ rows, canMessage }: { rows: TodayData["quiet"]; canMessage: boolean }) {
  const [open, setOpen] = useState(false);
  const dialogs = useTodayDialogs();
  const listId = useId();
  return (
    <li className="px-5 py-3.5 max-[759px]:px-4" data-testid="today-quiet">
      <div className="flex flex-col gap-3 min-[760px]:flex-row min-[760px]:items-center min-[760px]:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="m-0 font-semibold">{rows.length === 1 ? "1 person hasn’t" : `${rows.length} people haven’t`} heard from you in two weeks</p>
          <p className="m-0 text-sm text-text-muted">{names(rows)}</p>
        </div>
        <button type="button" className={`${button({ variant: "secondary" })} shrink-0`} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)} data-testid="today-catch-up">
          Catch up
        </button>
      </div>
      <ul id={listId} hidden={!open} className="m-0 mt-3 list-none divide-y divide-divider border-t border-divider p-0">
        {rows.map((p) => (
          <li key={p.applicationId} className="flex items-center justify-between gap-3 py-2" data-testid="today-quiet-person">
            <span className="min-w-0">
              <span className="block break-words font-semibold">{p.name}</span>
              <span className="block text-sm text-text-muted">{p.roleTitle}</span>
            </span>
            {canMessage && p.hasEmail ? (
              <button
                type="button"
                className={`${actionClass(true)} max-[759px]:flex-none`}
                disabled={dialogs.busy}
                onClick={() => dialogs.open({ kind: "message", person: { applicationId: p.applicationId, roleId: "", name: p.name }, decision: null })}
              >
                Message<span className="sr-only"> {p.name}</span>
              </button>
            ) : (
              <span className="text-sm text-text-muted">{p.hasEmail ? null : "No email address"}</span>
            )}
          </li>
        ))}
      </ul>
    </li>
  );
}
