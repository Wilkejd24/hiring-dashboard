"use client";

// In the Add and Edit task dialog: who a step is for (stories 8.3 and 26.9), and what it gives (26.10).

import { inputClass } from "@/components/controls/styles";
import { FieldError } from "@/components/forms/form-messages";
import { FIT_LABELS, fitFlags, type Fit } from "@/data/hiring/onboarding-fits";
import { GIVES_LABELS, gives, type Gives } from "@/data/hiring/onboarding-gives";

export function TaskFitFields({ onlyIfMinors, onlyFor, disabled, onMinors, onOnlyFor }: { onlyIfMinors: boolean; onlyFor: Fit[]; disabled: boolean; onMinors: (on: boolean) => void; onOnlyFor: (fits: Fit[]) => void }) {
  return (
    <fieldset>
      <legend className="eyebrow">Only some roles or people (optional)</legend>
      <div className="mt-1 flex flex-col gap-2 text-base">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={onlyIfMinors} disabled={disabled} onChange={(e) => onMinors(e.target.checked)} />
          Only if the role works with minors
        </label>
        {fitFlags.map((flag) => (
          <label key={flag} className="flex items-center gap-2">
            <input type="checkbox" checked={onlyFor.includes(flag)} disabled={disabled} onChange={(e) => onOnlyFor(e.target.checked ? [...onlyFor, flag] : onlyFor.filter((f) => f !== flag))} />
            Only for: {FIT_LABELS[flag]}
          </label>
        ))}
      </div>
      <p className="mt-1 text-sm text-text-muted">With several ticked, all of them must be true.</p>
    </fieldset>
  );
}

export function TaskGivesField({ value, disabled, error, onChange }: { value: Gives | ""; disabled: boolean; error?: string; onChange: (value: Gives | "") => void }) {
  return (
    <div>
      <label htmlFor="task-gives" className="eyebrow block">
        This gives them
      </label>
      <select id="task-gives" className={inputClass} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as Gives | "")} aria-invalid={error ? true : undefined} aria-describedby={error ? "task-gives-error" : undefined}>
        <option value="">Nothing to collect later</option>
        {gives.map((g) => (
          <option key={g} value={g}>
            {GIVES_LABELS[g]}
          </option>
        ))}
      </select>
      <FieldError id="task-gives-error" message={error} />
    </div>
  );
}
