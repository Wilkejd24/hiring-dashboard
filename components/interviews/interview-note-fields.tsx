"use client";

// The two optional notes: one to the candidate, one for the interviewers.

import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import { field } from "./schedule-field-label";
import type { ScheduleFields } from "./use-schedule-fields";

export function InterviewNoteFields({ candidateName, form }: { candidateName: string; form: ScheduleFields }) {
  const { note, setNote, interviewerNote, setInterviewerNote, fields } = form;
  return (
    <>
      <div>
        <label htmlFor="interview-note" className={field}>
          Note to {candidateName.split(/\s+/)[0]} (optional)
        </label>
        <textarea id="interview-note" rows={3} className={inputClass} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} aria-invalid={fields.note ? true : undefined} aria-describedby={fields.note ? "interview-note-error" : undefined} />
        <FieldError id="interview-note-error" message={fields.note} />
      </div>

      <div>
        <label htmlFor="interview-interviewer-note" className={field}>
          Notes for interviewers (optional)
        </label>
        <textarea id="interview-interviewer-note" rows={2} className={inputClass} value={interviewerNote} maxLength={1000} onChange={(e) => setInterviewerNote(e.target.value)} aria-invalid={fields.interviewerNote ? true : undefined} aria-describedby={fields.interviewerNote ? "interview-interviewer-note-hint interview-interviewer-note-error" : "interview-interviewer-note-hint"} />
        <p id="interview-interviewer-note-hint" className="mt-1 text-xs text-text-muted">
          Only staff see this.
        </p>
        <FieldError id="interview-interviewer-note-error" message={fields.interviewerNote} />
      </div>
    </>
  );
}
