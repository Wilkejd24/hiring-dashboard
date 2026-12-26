"use client";

// The form that adds a year's chart of accounts, empty or copied.

import { useState } from "react";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { addChartYearAction } from "./actions";
import { label } from "./field-label";
import { Buttons } from "./form-buttons";
import { useSave } from "@/components/forms/use-save";

export function YearForm({ suggested, copyable, done, close }: { suggested: number; copyable: number | null; done: (year: number) => void; close: () => void }) {
  const [year, setYear] = useState(String(suggested));
  const [copy, setCopy] = useState(copyable !== null);
  const { save, pending, error } = useSave();
  useUnsavedGuard(useChanged({ year, copy }) && !pending, "Discard this unsaved year?");
  const fields = error?.fields ?? {};
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(() => addChartYearAction({ year, copyFrom: copy ? copyable : null }), "Year added", (d) => done(d.year));
      }}
    >
      <div>
        <label htmlFor="new-year" className={label}>
          Year
        </label>
        <input id="new-year" inputMode="numeric" className={`${inputClass} max-w-32`} value={year} maxLength={4} onChange={(e) => setYear(e.target.value)} aria-invalid={fields.year ? true : undefined} aria-describedby={fields.year ? "new-year-error" : undefined} />
        <FieldError id="new-year-error" message={fields.year} />
      </div>
      {copyable !== null ? (
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">Start with</legend>
          {[
            { value: true, text: `Copy the ${copyable} accounts` },
            { value: false, text: "Start empty" },
          ].map((o) => (
            <label key={o.text} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="radio" name="start-with" className="size-4 accent-accent" checked={copy === o.value} onChange={() => setCopy(o.value)} />
              {o.text}
            </label>
          ))}
        </fieldset>
      ) : null}
      <FieldError id="new-year-copy-error" message={fields.copyFrom} />
      {error && error.code !== "invalid_input" ? <ErrorBox>{error.message}</ErrorBox> : null}
      <Buttons close={close} pending={pending} submit="Add year" />
    </form>
  );
}
