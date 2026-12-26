"use client";

// The fields for any other assessment: its name and result.

import { OTHER_NAME_MAX, OTHER_RESULT_MAX } from "@/data/hiring/assessments";
import type { BodyProps } from "./assessment-body-props";
import { FieldError } from "./field-error";
import { control, labelClass } from "./field-styles";

export function OtherAssessmentFields({ p, update, id, name, err, errId }: Pick<BodyProps, "p" | "update" | "id" | "name" | "err" | "errId">) {
  return (
    <div className="flex flex-col gap-3">
      <div>
        <label htmlFor={id("name")} className={labelClass}>
          Assessment name
        </label>
        <input
          id={id("name")}
          name={name("name")}
          type="text"
          maxLength={OTHER_NAME_MAX}
          value={p.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="For example, Myers-Briggs"
          className={control}
          aria-invalid={err("name") ? true : undefined}
          aria-describedby={err("name") ? errId("name") : undefined}
        />
        <FieldError id={errId("name")} message={err("name")} />
      </div>
      <div>
        <label htmlFor={id("result")} className={labelClass}>
          Result
        </label>
        <textarea
          id={id("result")}
          name={name("result")}
          rows={2}
          maxLength={OTHER_RESULT_MAX}
          value={p.result}
          onChange={(e) => update({ result: e.target.value })}
          className={control}
          aria-invalid={err("result") ? true : undefined}
          aria-describedby={err("result") ? errId("result") : undefined}
        />
        <FieldError id={errId("result")} message={err("result")} />
      </div>
    </div>
  );
}
