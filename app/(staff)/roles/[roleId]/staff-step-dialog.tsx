"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { StepView } from "@/data/access/candidates";
import { acceptsByName, formatFileSize, MAX_DOCUMENT_BYTES } from "@/data/core/document-types";
import { answerField, VIDEO_NOTE_MAX, VIDEO_URL_MAX } from "@/data/hiring/answers";
import { LONG_ANSWER_MAX, SHORT_ANSWER_MAX } from "@/data/hiring/setup-text";
import { recordStepAction } from "../step-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useFormChanged } from "@/components/unsaved-work/leaving";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

const ACCEPT = ".pdf,.docx,.doc";
const labelClass = "mb-1 block text-sm font-semibold";
const fieldClass = `${inputClass} max-[759px]:min-h-11`;

type Live = StepView["submissions"][number] | null;

function StepForm({ applicationId, view, live, firstName, onClose }: { applicationId: string; view: StepView; live: Live; firstName: string; onClose: () => void }) {
  const { step } = view;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { ref: form, changed, onChange } = useFormChanged();
  useUnsavedGuard(changed && !pending, "Discard these unsaved answers?");
  const answerOf = (id: string) => live?.answers.find((a) => a.questionId === id)?.answer ?? "";
  // A correction also shows what was answered under a question the role has since taken out.
  const questions =
    step.kind === "questionnaire"
      ? [
          ...step.questions,
          ...(live?.answers ?? [])
            .filter((a) => a.answer !== "" && !step.questions.some((q) => q.id === a.questionId))
            .map((a) => ({ id: a.questionId, label: a.label, long: a.long, required: false })),
        ]
      : [];
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(questions.map((q) => [q.id, answerOf(q.id)])));
  const blankRequired = questions.filter((q) => q.required && !(typed[q.id] ?? "").trim());

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const file = data.get("file");
    if (file && typeof file !== "string" && file.name) {
      const check = acceptsByName(file.name, file.size);
      if (!check.ok || file.size > MAX_DOCUMENT_BYTES) {
        const message = check.ok ? "Larger than the 25 MB limit." : check.message;
        setErrors({ file: message });
        setError(message);
        return;
      }
    }
    setError(null);
    setErrors({});
    startTransition(async () => {
      try {
        const result = await recordStepAction(applicationId, step.id, data);
        if (result.ok) {
          announceSaved(live ? "Corrected." : `Added for ${firstName}.`);
          onClose();
          return;
        }
        setErrors(result.error.fields ?? {});
        setError(result.error.message);
      } catch {
        setError(COULD_NOT_SAVE);
      }
    });
  }

  return (
    <form ref={form} onChange={onChange} onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="kind" value={step.kind} />
      {live ? <input type="hidden" name="corrects" value={live.id} /> : null}
      <p className="text-sm text-text-muted">Nothing is sent to {firstName}.</p>
      {step.kind === "questionnaire" ? (
        <>
          {questions.map((q) => {
            const name = answerField(q.id);
            const common = {
              id: name,
              name,
              defaultValue: answerOf(q.id),
              maxLength: q.long ? LONG_ANSWER_MAX : SHORT_ANSWER_MAX,
              className: fieldClass,
              "aria-invalid": errors[name] ? true : undefined,
              "aria-describedby": errors[name] ? `${name}-error` : undefined,
              onChange: (e: { target: { value: string } }) => setTyped((t) => ({ ...t, [q.id]: e.target.value })),
            };
            return (
              <div key={q.id}>
                <label htmlFor={name} className={labelClass}>
                  {q.label}
                  {q.required ? <span className="font-normal text-text-muted"> (required)</span> : null}
                </label>
                {q.long ? <textarea rows={4} {...common} /> : <input type="text" {...common} />}
                <FieldError id={`${name}-error`} message={errors[name]} />
              </div>
            );
          })}
          <div>
            <label htmlFor="step-file" className={labelClass}>
              Completed questionnaire (PDF or Word)
            </label>
            <input
              id="step-file"
              name="file"
              type="file"
              accept={ACCEPT}
              className="block min-h-11 w-full text-sm"
              aria-invalid={errors.file ? true : undefined}
              aria-describedby="step-file-hint"
            />
            <p id="step-file-hint" className="mt-1 text-sm text-text-muted">
              Instead of typing, or as well. Up to {formatFileSize(MAX_DOCUMENT_BYTES)}.
              {live?.file ? ` A new file replaces ${live.file.fileName}.` : ""}
            </p>
            <FieldError id="step-file-error" message={errors.file} />
            {live?.file ? (
              <label className="mt-1 flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="removeFile" className="h-5 w-5" /> Remove {live.file.fileName}
              </label>
            ) : null}
          </div>
          {blankRequired.length > 0 ? (
            <div className="text-sm text-text-muted" data-testid="blank-required">
              <p>You can still save. Required and left blank:</p>
              <ul className="list-disc pl-5">
                {blankRequired.map((q) => (
                  <li key={q.id}>{q.label}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : (
        <>
          <div>
            <label htmlFor="step-url" className={labelClass}>
              Video link
            </label>
            <input
              id="step-url"
              name="url"
              type="url"
              inputMode="url"
              maxLength={VIDEO_URL_MAX}
              defaultValue={live?.video?.url ?? ""}
              className={fieldClass}
              aria-invalid={errors.url ? true : undefined}
              aria-describedby="step-url-hint step-url-error"
            />
            <p id="step-url-hint" className="mt-1 text-sm text-text-muted">
              Paste a link (YouTube, Google Drive, Dropbox). Video files can&apos;t be uploaded.
            </p>
            <FieldError id="step-url-error" message={errors.url} />
          </div>
          <div>
            <label htmlFor="step-note" className={labelClass}>
              Note (optional)
            </label>
            <textarea id="step-note" name="note" rows={3} maxLength={VIDEO_NOTE_MAX} defaultValue={live?.video?.note ?? ""} className={fieldClass} />
            <FieldError id="step-note-error" message={errors.note} />
          </div>
        </>
      )}
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={`${textButton} max-[759px]:min-h-11`} onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

/** "Add answers" or "Add video" on a step, and "Correct" for what staff added. */
export function StaffStepButton({ applicationId, view, firstName }: { applicationId: string; view: StepView; firstName: string }) {
  const [open, setOpen] = useState(false);
  const live = view.submissions.find((s) => s.supersededAt === null) ?? null;
  // What the candidate sent is never changed here.
  if (view.state === "completed" && !live?.addedByName) return null;
  const correcting = view.state === "completed";
  const video = view.step.kind === "intro_video";
  const label = correcting ? "Correct" : video ? "Add video" : "Add answers";
  return (
    <>
      <button type="button" className={secondaryButton} aria-label={`${label}: ${view.step.title}`} onClick={() => setOpen(true)}>
        {label}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={`${label}: ${view.step.title}`} testId="staff-step-dialog">
        {open ? <StepForm applicationId={applicationId} view={view} live={correcting ? live : null} firstName={firstName} onClose={() => setOpen(false)} /> : null}
      </Dialog>
    </>
  );
}
