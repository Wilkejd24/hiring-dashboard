"use client";

// What a bulk dialog shows when it has finished: who was done and who wasn't, and why.

import { primaryButton } from "@/components/controls/styles";
import type { Outcome } from "./use-bulk-run";

export function Results({ outcomes, doneLabel, onClose, children }: { outcomes: Outcome[]; doneLabel: string; onClose: () => void; children?: React.ReactNode }) {
  const done = outcomes.filter((o) => o.ok);
  const not = outcomes.filter((o) => !o.ok);
  return (
    <div className="flex flex-col gap-3" data-testid="bulk-results">
      {done.length > 0 ? (
        <section>
          <h3 className="mb-1 text-sm font-semibold">
            {doneLabel} ({done.length})
          </h3>
          <ul className="m-0 max-h-40 list-disc overflow-y-auto pl-5 text-sm" data-testid="bulk-done">
            {done.map((o) => (
              <li key={o.person.id}>
                {o.person.name}
                {o.note ? <span className="text-text-muted">: {o.note}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {not.length > 0 ? (
        <section>
          <h3 className="mb-1 text-sm font-semibold">Not done ({not.length})</h3>
          <ul className="m-0 max-h-40 list-disc overflow-y-auto pl-5 text-sm" data-testid="bulk-refused">
            {not.map((o) => (
              <li key={o.person.id}>
                <b>{o.person.name}</b>: {o.note}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-sm text-text-muted">They stay selected.</p>
        </section>
      ) : null}
      {children}
      <div className="flex justify-end">
        <button type="button" className={primaryButton} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
