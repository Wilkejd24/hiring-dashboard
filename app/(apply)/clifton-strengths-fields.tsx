"use client";

// The CliftonStrengths fields: the top themes, ranked, each chosen once.

import { assessmentSlot, CLIFTON_THEMES, CLIFTON_TOP } from "@/data/hiring/assessments";
import type { BodyProps } from "./assessment-body-props";
import { FieldError } from "./field-error";
import { control, labelClass } from "./field-styles";

export function CliftonStrengthsFields({ assessment, p, update, id, err, errId }: Pick<BodyProps, "assessment" | "p" | "update" | "id" | "err" | "errId">) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("themes") ? errId("themes") : undefined}>
      <legend className={labelClass}>Your top {CLIFTON_TOP} themes, in order</legend>
      <ol className="m-0 flex list-none flex-col gap-2 p-0">
        {p.themes.map((value, i) => {
          const slot = assessmentSlot(assessment, "themes", i + 1);
          const taken = new Set(p.themes.filter((t, j) => t && j !== i));
          return (
            <li key={slot} className="grid grid-cols-[2rem_1fr] items-center gap-2">
              <label
                htmlFor={`${id("themes")}-${i + 1}`}
                className={`flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${value ? "bg-accent-soft text-accent-soft-text" : "bg-surface-sunken text-text-muted"}`}
              >
                <span className="sr-only">Theme </span>
                {i + 1}
              </label>
              <select
                id={`${id("themes")}-${i + 1}`}
                name={slot}
                value={value}
                onChange={(e) => update({ themes: p.themes.map((t, j) => (j === i ? e.target.value : t)) })}
                className={`${control} ui-select`}
                aria-invalid={err("themes") ? true : undefined}
              >
                <option value="">{i === 0 ? "Choose your top theme" : `Choose theme ${i + 1}`}</option>
                {CLIFTON_THEMES.filter((t) => !taken.has(t)).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </li>
          );
        })}
      </ol>
      <FieldError id={errId("themes")} message={err("themes")} />
    </fieldset>
  );
}
