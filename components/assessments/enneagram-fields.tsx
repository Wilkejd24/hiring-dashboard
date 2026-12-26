"use client";

// The Enneagram fields: the type, and the wing next to it.

import { ENNEAGRAM_TYPES } from "@/data/hiring/assessments";
import type { BodyProps } from "./assessment-body-props";
import { FieldError } from "./field-error";
import { labelClass } from "./field-styles";
import { Chip } from "./pick-chip";

export function EnneagramFields({ p, update, id, name, err, errId }: Pick<BodyProps, "p" | "update" | "id" | "name" | "err" | "errId">) {
  const type = Number(p.type);
  const wings = type >= 1 && type <= 9 ? [type === 1 ? 9 : type - 1, type === 9 ? 1 : type + 1] : [];
  return (
    <div className="flex flex-col gap-4">
      <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("type") ? errId("type") : undefined}>
        <legend className={labelClass}>Type</legend>
        <div className="grid grid-cols-5 gap-2 min-[480px]:grid-cols-9">
          {ENNEAGRAM_TYPES.map((t) => (
            <Chip
              key={t}
              type="radio"
              id={`${id("type")}-${t}`}
              name={name("type")}
              value={String(t)}
              checked={p.type === String(t)}
              invalid={Boolean(err("type"))}
              label={`Type ${t}`}
              onChange={() => update({ type: String(t), wing: "" })}
            >
              {t}
            </Chip>
          ))}
        </div>
        <FieldError id={errId("type")} message={err("type")} />
      </fieldset>
      <fieldset className="m-0 min-w-0 border-0 p-0" aria-describedby={err("wing") ? errId("wing") : `${id("wing")}-hint`}>
        <legend className={labelClass}>
          Wing <span className="font-normal text-text-muted">(optional)</span>
        </legend>
        {wings.length === 0 ? (
          <p id={`${id("wing")}-hint`} className="text-sm text-text-muted">
            Choose your type first. A wing is one of the two types next to it.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-2 min-[480px]:max-w-sm">
            {wings.map((w) => (
              <Chip
                key={w}
                type="radio"
                id={`${id("wing")}-${w}`}
                name={name("wing")}
                value={String(w)}
                checked={p.wing === String(w)}
                invalid={Boolean(err("wing"))}
                onChange={() => update({ wing: String(w) })}
              >
                {p.type}w{w}
              </Chip>
            ))}
            <Chip type="radio" id={`${id("wing")}-none`} name={name("wing")} value="" checked={p.wing === ""} invalid={Boolean(err("wing"))} onChange={() => update({ wing: "" })}>
              None
            </Chip>
          </div>
        )}
        {wings.length > 0 ? (
          <p id={`${id("wing")}-hint`} className="sr-only">
            A wing is one of the two types next to yours.
          </p>
        ) : null}
        <FieldError id={errId("wing")} message={err("wing")} />
      </fieldset>
    </div>
  );
}
