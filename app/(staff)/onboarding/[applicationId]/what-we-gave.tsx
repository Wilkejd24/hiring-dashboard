"use client";

// Story 26.10: "What we gave" on a new hire's page. It fills in as the steps are ticked, here or in the list.

import { useState } from "react";
import { Check } from "@/components/icons/icons";
import { secondaryButton, textButton } from "@/components/controls/styles";
import { useSave } from "@/components/forms/use-save";
import { ErrorBox } from "@/components/forms/form-messages";
import { firstNameOf } from "@/data/core/first-name";
import type { GivenRow, GivenView } from "@/data/hiring/onboarding-given-view";
import { GIVES_LABELS, PORTAL } from "@/data/hiring/onboarding-gives";
import { dayWords } from "@/data/hiring/onboarding-model";
import { AddGivenDialog } from "./add-given-dialog";
import { removeGivenAction, untickTaskAction } from "./given-actions";
import { GiveDialog } from "./give-dialog";
import { PortalAccount } from "./portal-account";

const whenAndWho = (day: string | null, name: string | null, today: string) => [day ? dayWords(day, today) : null, name ? firstNameOf(name) : null].filter(Boolean).join(", ");

function rowLine(r: GivenRow, today: string): string {
  if (!r.done) return r.byName ? `Not yet · ${firstNameOf(r.byName)}` : "Not yet";
  if (r.gone) return "They don’t have it now";
  if (r.kind === PORTAL && !r.byName) return `${whenAndWho(r.givenOn, null, today)} · ticks itself`;
  return [r.note, whenAndWho(r.givenOn, r.byName, today)].filter(Boolean).join(" · ");
}

function Circle({ done, label, disabled, onClick }: { done: boolean; label?: string; disabled?: boolean; onClick?: () => void }) {
  const look = `flex size-6 items-center justify-center rounded-full border-2 ${done ? "border-sage bg-sage text-white" : "border-border-strong text-transparent"}`;
  const inside = <span className={look}>{done ? <Check size={14} /> : null}</span>;
  return onClick ? (
    <button type="button" className="flex size-11 shrink-0 items-center justify-center rounded-full" aria-label={label} aria-pressed={done} disabled={disabled} onClick={onClick}>
      {inside}
    </button>
  ) : (
    <span className="flex size-11 shrink-0 items-center justify-center">
      {inside}
      <span className="sr-only">{done ? "Given" : "Not yet"}</span>
    </span>
  );
}

export function WhatWeGave({ given, applicationId, first, canChange }: { given: GivenView; applicationId: string; first: string; canChange: boolean }) {
  const [giving, setGiving] = useState<GivenRow | null>(null);
  const [adding, setAdding] = useState(false);
  const { save, pending, error } = useSave();
  const { today } = given;
  const tickable = canChange && given.active;

  return (
    <section className="flex flex-col gap-3" aria-label={`What we gave ${first}`} data-testid="what-we-gave">
      <div>
        <h2 className="m-0 text-lg">What we gave {first}</h2>
        <p className="m-0 text-sm text-text-muted">Fills in as the steps are ticked. This is what to collect when they leave.</p>
      </div>
      {given.rows.length + given.added.length > 0 ? (
        <ul className="m-0 flex list-none flex-col divide-y divide-divider rounded-(--radius-lg) border border-border bg-surface p-0 shadow-card">
          {given.rows.map((r) => {
            const label = GIVES_LABELS[r.kind];
            // The portal line that ticked itself is changed by naming another account, not here.
            const change = !tickable || (r.done && r.kind === PORTAL && !r.byName) ? undefined : r.done ? () => save(() => untickTaskAction(r.taskId), "Unticked", () => {}) : () => setGiving(r);
            return (
              <li key={r.taskId} className="flex items-center gap-2 py-1.5 pr-3 pl-1" data-testid="given" data-done={r.done}>
                <Circle done={r.done} label={r.done ? `Untick ${label}` : `Tick ${label}`} disabled={pending} onClick={change} />
                <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                  <span className="font-semibold">{label}</span>
                  <span className="text-sm text-text-muted">{rowLine(r, today)}</span>
                </span>
              </li>
            );
          })}
          {given.added.map((l) => (
            <li key={l.id} className="flex items-center gap-2 py-1.5 pr-3 pl-1" data-testid="given" data-done>
              <Circle done />
              <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                <span className="font-semibold">{l.label}</span>
                <span className="text-sm text-text-muted">{[l.note, whenAndWho(l.givenOn, l.byName, today)].filter(Boolean).join(" · ")}</span>
              </span>
              {canChange ? (
                <button type="button" className={textButton} aria-label={`Remove ${l.label}`} disabled={pending} onClick={() => save(() => removeGivenAction(applicationId, l.id), "Removed", () => {})}>
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      {canChange ? (
        <>
          <button type="button" className={`${secondaryButton} min-h-11 self-start`} onClick={() => setAdding(true)}>
            Add something else
          </button>
          <p className="m-0 text-sm text-text-muted">Never write a password here.</p>
        </>
      ) : null}
      {given.choices && canChange ? <PortalAccount key={given.account?.id ?? "none"} applicationId={applicationId} first={first} account={given.account} choices={given.choices} /> : null}
      {giving ? <GiveDialog taskId={giving.taskId} title={`Tick “${GIVES_LABELS[giving.kind]}”`} onClose={() => setGiving(null)} /> : null}
      {adding ? <AddGivenDialog applicationId={applicationId} onClose={() => setAdding(false)} /> : null}
    </section>
  );
}
