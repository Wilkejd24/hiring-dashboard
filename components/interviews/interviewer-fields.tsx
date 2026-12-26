"use client";

// Who interviews: the tick list, and whose calendars the suggested times take into account.

import type { ScheduleData } from "@/data/access/interviews";
import { FieldError } from "@/components/forms/form-messages";
import { textButton } from "@/components/controls/styles";
import { field } from "./schedule-field-label";
import type { EditInterview } from "./schedule-interview-dialog";
import type { InterviewAvailability } from "./use-interview-availability";
import type { ScheduleFields } from "./use-schedule-fields";
import { firstNameOf } from "@/data/core/first-name";

/** "Pat Smith's calendar" (the same words the server uses). */
function calendarsOf(names: string[]): string {
  return `${names.map((n) => `${n}'s`).join(" and ")} calendar${names.length > 1 ? "s" : ""}`;
}

export function InterviewerFields({ edit, data, form, availability }: { edit?: EditInterview; data: ScheduleData; form: ScheduleFields; availability: InterviewAvailability }) {
  const { emailMode, chosen, setChosen, fields, setReload } = form;
  const { connected, colleagues, unreadable } = availability;
  const lockedId = edit ? edit.lockedInterviewerId : data ? (emailMode ? data.schedulerId : data.ownerId) : "";
  const ownerFirst = data ? firstNameOf(data.ownerName) : "";

  return (
    <fieldset>
      <legend className={field}>Interviewers</legend>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="interviewers">
        {data.staff.map((s) => {
          const owner = s.id === lockedId;
          return (
            <li key={s.id}>
              <label className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
                <input
                  type="checkbox"
                  checked={owner || chosen.has(s.id)}
                  disabled={owner}
                  onChange={(e) =>
                    setChosen((current) => {
                      const next = new Set(current);
                      if (e.target.checked) next.add(s.id);
                      else next.delete(s.id);
                      return next;
                    })
                  }
                />
                {s.name}
              </label>
            </li>
          );
        })}
      </ul>
      <FieldError id="interview-interviewers-error" message={fields.interviewerIds} />
      {connected ? (
        <p className="mt-1 text-xs text-text-muted" data-testid="calendar-checked-note">
          {colleagues.length > 0 ? `Times shown are when ${ownerFirst} and everyone ticked are free.` : `Times shown are when ${ownerFirst} is free.`}
        </p>
      ) : null}
      {unreadable.length > 0 ? (
        <div className="mt-2 text-sm text-warning-text" role="status" data-testid="calendar-unreadable">
          <p className="m-0 font-semibold">Couldn&apos;t read {calendarsOf(unreadable.map((s) => s.name))}, so no times are suggested.</p>
          <p className="m-0">
            {unreadable.some((s) => s.id === data.schedulerId) ? "Connect yours" : "Ask them to sign in and connect it"} at{" "}
            <a href="/my-calendar" target="_blank" rel="noreferrer">
              Your calendar
            </a>{" "}
            (/my-calendar).{" "}
            <button type="button" className={textButton} onClick={() => setReload((n) => n + 1)}>
              Check again
            </button>
          </p>
        </div>
      ) : null}
    </fieldset>
  );
}
