"use client";

// The Working Genius fields: two picks each for geniuses, competencies and frustrations.

import { Check } from "@/components/icons/icons";
import { assessmentSlot, WORKING_GENIUS_GROUP_LABELS, WORKING_GENIUS_GROUPS, WORKING_GENIUS_PER_GROUP, WORKING_GENIUS_TYPES } from "@/data/hiring/assessments";
import type { BodyProps } from "./assessment-body-props";
import { FieldError } from "./field-error";
import { labelClass } from "./field-styles";
import { Chip } from "./pick-chip";

export function WorkingGeniusFields({ assessment, p, update, id, err, errId }: Pick<BodyProps, "assessment" | "p" | "update" | "id" | "err" | "errId">) {
  const groupOf = (t: string) => WORKING_GENIUS_GROUPS.find((g) => p.wg[g].includes(t));
  return (
    <div className="flex flex-col gap-4">
      {WORKING_GENIUS_GROUPS.map((group) => {
        const picked = p.wg[group];
        return (
          <fieldset key={group} className="m-0 min-w-0 border-0 p-0" aria-describedby={err(group) ? errId(group) : `${id(group)}-hint`}>
            <legend className={labelClass}>{WORKING_GENIUS_GROUP_LABELS[group]}</legend>
            <p id={`${id(group)}-hint`} className="-mt-0.5 mb-1.5 text-sm text-text-muted">
              Pick up to {WORKING_GENIUS_PER_GROUP}.{" "}
              <span className="tabular-nums">
                {picked.length} of {WORKING_GENIUS_PER_GROUP} chosen
              </span>
            </p>
            <div className="grid grid-cols-2 gap-2 min-[560px]:grid-cols-3">
              {WORKING_GENIUS_TYPES.map((t, i) => {
                const on = picked.includes(t);
                const elsewhere = groupOf(t);
                const blocked = !on && (picked.length >= WORKING_GENIUS_PER_GROUP || (elsewhere !== undefined && elsewhere !== group));
                return (
                  <Chip
                    key={t}
                    type="checkbox"
                    id={`${id(group)}-${i + 1}`}
                    // One slot per type: the server reads every numbered slot and keeps at most two.
                    name={assessmentSlot(assessment, group, i + 1)}
                    value={t}
                    checked={on}
                    disabled={blocked}
                    invalid={Boolean(err(group))}
                    label={elsewhere && elsewhere !== group ? `${t} (already one of your ${WORKING_GENIUS_GROUP_LABELS[elsewhere].toLowerCase()})` : t}
                    onChange={(checked) =>
                      update({ wg: { ...p.wg, [group]: checked ? WORKING_GENIUS_TYPES.filter((x) => x === t || picked.includes(x)) : picked.filter((x) => x !== t) } })
                    }
                  >
                    {on ? <Check size={16} /> : null}
                    {t}
                  </Chip>
                );
              })}
            </div>
            <FieldError id={errId(group)} message={err(group)} />
          </fieldset>
        );
      })}
    </div>
  );
}
