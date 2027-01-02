"use client";

// The two choices where a decline can't send on the spot: tell them later, or send nothing.

import { useId } from "react";

export const NOTHING_SENT = "No email is sent, and you won’t be reminded to tell them.";

export function LaterOrNothing({ legend, nothing, onChange, disabled }: { legend: string; nothing: boolean; onChange: (nothing: boolean) => void; disabled: boolean }) {
  const name = useId();
  return (
    <fieldset className="mt-3" data-testid="decline-tell">
      <legend className="eyebrow">{legend}</legend>
      <div className="mt-1 flex flex-col gap-1 text-base">
        <label className="flex items-center gap-1.5 max-[759px]:min-h-11">
          <input type="radio" name={name} checked={!nothing} disabled={disabled} onChange={() => onChange(false)} />
          Send it later, with the decision batch
        </label>
        <label className="flex items-center gap-1.5 max-[759px]:min-h-11">
          <input type="radio" name={name} checked={nothing} disabled={disabled} onChange={() => onChange(true)} />
          Don’t send anything
        </label>
      </div>
      {nothing ? <p className="mt-1 text-sm text-text-muted">{NOTHING_SENT}</p> : null}
    </fieldset>
  );
}
