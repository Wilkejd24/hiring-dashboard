"use client";

// Where the interview is: the address, phone number or video link.

import { PhoneInput } from "@/components/controls/contact-inputs";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { WHERE_LABEL, type PlaceKind } from "./interview-place";
import { field } from "./schedule-field-label";
import type { EditInterview } from "./schedule-interview-dialog";
import type { ScheduleFields } from "./use-schedule-fields";

export function InterviewWhereField({ edit, form, activeKind, whereOptions }: { edit?: EditInterview; form: ScheduleFields; activeKind: PlaceKind; whereOptions: PlaceKind[] }) {
  const { places, setPlaces, setPlaceKind, phoneBlur, setPhoneBlur, fields } = form;
  return (
    <div>
      {edit ? (
        <>
      <label htmlFor="interview-where" className={field}>
        Where
      </label>
      <select id="interview-where" className={`${inputClass} min-h-11`} value={activeKind} onChange={(e) => setPlaceKind(e.target.value as PlaceKind)}>
        {whereOptions.map((k) => (
          <option key={k} value={k}>
            {WHERE_LABEL[k]}
          </option>
        ))}
      </select>
        </>
      ) : null}
      <FieldError id="interview-where-error" message={fields.placeKind} />
      {activeKind !== "meet" ? (
        <>
          <label htmlFor="interview-place" className="sr-only">
            {activeKind === "in_person" ? "Address" : activeKind === "phone" ? "Phone number we'll call" : "Video link"}
          </label>
          {activeKind === "phone" ? (
            <PhoneInput
              id="interview-place"
              className={`${inputClass} mt-2`}
              value={places.phone}
              required
              onValueChange={(next) => setPlaces((p) => ({ ...p, phone: next }))}
              onCheck={setPhoneBlur}
              aria-invalid={fields.place || phoneBlur ? true : undefined}
              aria-describedby={fields.place || phoneBlur ? "interview-place-error" : undefined}
            />
          ) : (
            <input
              id="interview-place"
              className={`${inputClass} mt-2`}
              value={places[activeKind]}
              maxLength={500}
              required
              inputMode={activeKind === "video" ? "url" : undefined}
              placeholder={activeKind === "video" ? "https://…" : undefined}
              onChange={(e) => setPlaces((p) => ({ ...p, [activeKind]: e.target.value }))}
              aria-invalid={fields.place ? true : undefined}
              aria-describedby={fields.place ? "interview-place-error" : undefined}
            />
          )}
          <FieldError id="interview-place-error" message={fields.place ?? (activeKind === "phone" ? (phoneBlur ?? undefined) : undefined)} />
        </>
      ) : null}
    </div>
  );
}
