"use client";

// What kind of interview: a saved template, the type, the title and the length.

import { formatPhone } from "@/data/core/phone-format";
import type { ScheduleData } from "@/data/access/interviews";
import { INTERVIEW_TYPES } from "@/data/hiring/interview-types";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton } from "@/components/controls/styles";
import { churchAddress, kindFor } from "./interview-place";
import { field } from "./schedule-field-label";
import type { EditInterview } from "./schedule-interview-dialog";
import type { InterviewAvailability } from "./use-interview-availability";
import type { ScheduleFields } from "./use-schedule-fields";

export function InterviewBasicsFields({ edit, data, form, availability }: { edit?: EditInterview; data: ScheduleData; form: ScheduleFields; availability: InterviewAvailability }) {
  const { templateId, setTemplateId, setTypeId, typeId, setLength, setPlaces, setPlaceKind, emailMode, setInterviewerNote, setChosen, setSlot, setForce, title, setTitle, fields } = form;
  const { connected, lengthMinutes, lengthOk, lengthChoices } = availability;

  /** Epic 16 story 6: fills the form from a saved setup; everything stays editable. */
  function applyTemplate(id: string) {
    setTemplateId(id);
    const t = data?.templates.find((x) => x.id === id);
    if (!t) return;
    setTypeId(t.typeId);
    setLength(String(t.lengthMinutes));
    setPlaces({
      in_person: t.typeId === "in_person" && t.place ? t.place : churchAddress(),
      phone: formatPhone(t.typeId === "phone" && t.place ? t.place : data!.candidatePhone),
      video: t.typeId === "video" && t.place ? t.place : "",
    });
    setPlaceKind(t.typeId === "video" && (t.place || emailMode) ? "video" : kindFor(t.typeId, connected));
    setInterviewerNote(t.interviewerNote ?? "");
    const active = new Set(data!.staff.map((s) => s.id));
    setChosen(new Set([data!.ownerId, ...t.interviewerIds.filter((i) => active.has(i))]));
    setSlot(null);
    setForce(false);
  }

  return (
    <>
      {edit || data.templates.length === 0 ? null : (
        <div>
          <label htmlFor="interview-template" className={field}>
            Start from a template
          </label>
          <select id="interview-template" className={`${inputClass} min-h-11`} value={templateId} onChange={(e) => applyTemplate(e.target.value)}>
            <option value="">None</option>
            {data.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
      )}

      {edit ? null : (
      <div>
        <span id="interview-type-label" className={field}>
          Interview type
        </span>
        <div role="radiogroup" aria-labelledby="interview-type-label" className="grid grid-cols-3 gap-2" data-testid="interview-type-picker">
          {INTERVIEW_TYPES.map((t) => (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={typeId === t.id}
              className={`${typeId === t.id ? primaryButton : secondaryButton} min-h-11`}
              onClick={() => {
                setTypeId(t.id);
                setPlaceKind(emailMode && t.id === "video" ? "video" : kindFor(t.id, connected));
                setSlot(null);
                setForce(false);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <FieldError id="interview-type-error" message={fields.typeId} />
      </div>
      )}

      <div>
        <label htmlFor="interview-title" className={field}>
          Title
        </label>
        <input id="interview-title" className={inputClass} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} aria-invalid={fields.title ? true : undefined} aria-describedby={fields.title ? "interview-title-error" : undefined} />
        <FieldError id="interview-title-error" message={fields.title} />
      </div>

      <div>
        <span id="interview-length-label" className={field}>
          Length
        </span>
        <div role="radiogroup" aria-labelledby="interview-length-label" className="grid grid-cols-3 gap-2" data-testid="interview-length-picker">
          {lengthChoices.map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={lengthMinutes === m}
              className={`${lengthMinutes === m ? primaryButton : secondaryButton} min-h-11`}
              onClick={() => {
                setLength(String(m));
                setSlot(null);
              }}
            >
              {m} minutes
            </button>
          ))}
        </div>
        <FieldError id="interview-length-error" message={fields.lengthMinutes ?? (lengthOk ? undefined : "Choose 30, 60 or 90 minutes.")} />
      </div>
    </>
  );
}
