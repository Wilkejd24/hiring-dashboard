"use client";

// The DISC fields: a primary style and an optional secondary one.

import { DISC_STYLES, type DiscStyle } from "@/data/hiring/assessments";
import type { BodyProps } from "./assessment-body-props";
import { FieldError } from "./field-error";
import { labelClass } from "./field-styles";
import { Chip } from "./pick-chip";

const DISC_WORDS: Record<DiscStyle, string> = { D: "Dominance", I: "Influence", S: "Steadiness", C: "Conscientiousness" };

export function DiscFields({ p, update, id, name, err, errId }: Pick<BodyProps, "p" | "update" | "id" | "name" | "err" | "errId">) {
  return (
    <div className="flex flex-col gap-4">
      {(["primary", "secondary"] as const).map((field) => (
        <fieldset key={field} className="m-0 min-w-0 border-0 p-0" aria-describedby={err(field) ? errId(field) : undefined}>
          <legend className={labelClass}>
            {field === "primary" ? "Primary style" : "Secondary style"}
            {field === "secondary" ? <span className="font-normal text-text-muted"> (optional)</span> : null}
          </legend>
          <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-4">
            {DISC_STYLES.map((s) => (
              <Chip
                key={s}
                type="radio"
                id={`${id(field)}-${s}`}
                name={name(field)}
                value={s}
                checked={p[field] === s}
                disabled={field === "secondary" && (!p.primary || p.primary === s)}
                invalid={Boolean(err(field))}
                label={`${s} (${DISC_WORDS[s]})`}
                onChange={() => (field === "primary" ? update({ primary: s, secondary: p.secondary === s ? "" : p.secondary }) : update({ secondary: s }))}
              >
                <span className="flex flex-col leading-tight">
                  <span className="text-lg">{s}</span>
                  <span className="text-xs font-semibold">{DISC_WORDS[s]}</span>
                </span>
              </Chip>
            ))}
          </div>
          {field === "secondary" && !p.primary ? <p className="mt-1 text-sm text-text-muted">Choose your primary style first.</p> : null}
          {field === "secondary" && p.secondary ? (
            <button type="button" className="mt-1 min-h-11 text-sm font-semibold text-accent underline-offset-4 hover:underline" onClick={() => update({ secondary: "" })}>
              Clear secondary style
            </button>
          ) : null}
          <FieldError id={errId(field)} message={err(field)} />
        </fieldset>
      ))}
    </div>
  );
}
