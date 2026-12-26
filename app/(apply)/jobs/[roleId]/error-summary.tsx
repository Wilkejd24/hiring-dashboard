"use client";

// The list of problems above the application form, each a link to its field.

import type { RefObject } from "react";
import { FIELD_IDS } from "./application-field-ids";
import type { Fields } from "./check-application";

export function ErrorSummary({
  orderedErrors,
  fields,
  form,
  summary,
}: {
  orderedErrors: string[];
  fields: Fields;
  form: RefObject<HTMLFormElement | null>;
  summary: RefObject<HTMLDivElement | null>;
}) {
  function goToField(event: React.MouseEvent<HTMLAnchorElement>, key: string) {
    const escaped = CSS.escape(key);
    const control =
      form.current?.querySelector<HTMLElement>(`[name="${escaped}"], [aria-describedby~="${escaped}-error"]`) ??
      (FIELD_IDS[key] ? document.getElementById(FIELD_IDS[key]) : null);
    event.preventDefault();
    // A key with no control of its own (for example a form-wide check): the summary keeps focus.
    (control ?? summary.current)?.focus();
  }

  return (
    <div
      ref={summary}
      role="alert"
      tabIndex={-1}
      className="rounded-(--radius) border border-l-4 border-danger-solid bg-danger-bg p-4"
      data-testid="error-summary"
    >
      <h2 className="text-base font-bold">
        {orderedErrors.length === 1 ? "There is 1 problem with your application" : `There are ${orderedErrors.length} problems with your application`}
      </h2>
      <ul className="mt-2 list-disc pl-5">
        {orderedErrors.map((key) => (
          <li key={key}>
            <a
              href={`#${FIELD_IDS[key] ?? `${key}-error`}`}
              onClick={(event) => goToField(event, key)}
              className="inline-flex min-h-11 items-center font-semibold text-text underline underline-offset-4"
            >
              {fields[key]}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
