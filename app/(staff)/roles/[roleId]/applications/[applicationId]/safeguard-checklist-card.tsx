"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { ChecklistView } from "@/src/access/candidates";
import { SAFEGUARD_CHECKLIST } from "@/src/hiring/safeguard-checklist";
import { formatDay } from "../../../../format";
import { setSafeguardCheckAction, type FormState } from "../../../actions";
import { announceSaved, ErrorBox, inputClass } from "../../../ui";

/**
 * E06-REQ-24..27 (story 6.5): the works-with-minors checklist, shown only in a
 * role that works with minors. Each item holds its state, when it was set and
 * who set it, never report contents. With `candidate.manage` a change saves at
 * once; everyone else reads it. Hired is refused until every item is complete.
 */
export function SafeguardChecklistCard({
  applicationId,
  checklist,
  canManage,
}: {
  applicationId: string;
  checklist: ChecklistView;
  canManage: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The chosen state shows at once while it saves; a refusal puts the saved one back.
  const [items, choose] = useOptimistic(checklist.items, (current, next: { item: string; state: string }) =>
    current.map((i) => (i.item === next.item ? { ...i, state: next.state } : i)),
  );

  function save(item: string, state: string) {
    setError(null);
    startTransition(async () => {
      choose({ item, state });
      let result: FormState;
      try {
        result = await setSafeguardCheckAction(applicationId, item, state);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
        return;
      }
      if (result?.ok) announceSaved("Checklist saved");
      else if (result) setError(result.error.message);
      else setError("Couldn't save. Try again.");
    });
  }

  // E07-REQ-33, 34: the badge follows the chosen state at once, says Saving… until the save returns, and goes back with the state on a refusal.
  const complete = SAFEGUARD_CHECKLIST.every((c) => items.find((i) => i.item === c.item)?.state === c.complete);
  return (
    <div className="rounded-lg border border-alabaster bg-white p-5" data-testid="safeguard-checklist">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="m-0">Works-with-minors checklist</h4>
        <span
          className={`rounded-sm px-2 py-0.5 text-xs font-semibold ${complete ? "bg-alabaster text-charcoal" : "border border-clay text-charcoal"}`}
          data-testid="safeguard-status"
        >
          {complete ? "Complete" : "Not complete"}
          {pending ? " · Saving…" : ""}
          <span role="status" aria-live="polite" className="sr-only">
            {pending ? "Saving" : ""}
          </span>
        </span>
      </div>
      <p className="mt-1 text-sm text-[#6d6a66]">
        {complete ? "Ready to record a hire." : "The candidate can't be marked hired until every item is complete."} Record the status only, never the report.
      </p>
      <ul className="m-0 mt-3 list-none p-0">
        {items.map((i) => {
          const entry = SAFEGUARD_CHECKLIST.find((c) => c.item === i.item)!;
          const id = `safeguard-${i.item}`;
          return (
            <li key={i.item} className="border-b border-alabaster py-2.5 last:border-b-0" data-testid="safeguard-item">
              {canManage ? (
                <>
                  <label htmlFor={id} className="mb-1 block text-sm font-semibold">
                    {i.label}
                  </label>
                  <select
                    id={id}
                    value={i.state}
                    disabled={pending}
                    onChange={(e) => save(i.item, e.target.value)}
                    className={`${inputClass} cursor-pointer disabled:cursor-wait`}
                  >
                    {entry.states.map((s) => (
                      <option key={s.state} value={s.state}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <p className="m-0 flex flex-wrap items-center justify-between gap-2 text-base">
                  <span className="text-sm font-semibold">{i.label}</span>
                  <b data-testid="safeguard-state">{i.stateLabel}</b>
                </p>
              )}
              <p className="mt-1 text-xs text-[#6d6a66]" data-testid="safeguard-set">
                {i.setAt ? `Set ${formatDay(i.setAt)}${i.setByName ? ` by ${i.setByName}` : ""}` : "Not set yet"}
              </p>
            </li>
          );
        })}
      </ul>
      {error ? <ErrorBox>{error}</ErrorBox> : null}
    </div>
  );
}
