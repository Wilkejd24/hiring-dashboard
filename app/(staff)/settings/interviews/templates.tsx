"use client";

import { useState, useTransition } from "react";
import { Card } from "@/components/display/card";
import {
  PLACE_HINT,
  PLACE_LABEL,
  TEMPLATE_NAME_MAX,
  type InterviewTemplate,
} from "@/data/hiring/interview-template-model";
import { formatPhone } from "@/data/core/phone-format";
import {
  INTERVIEW_LENGTHS,
  INTERVIEW_TYPES,
  interviewTypeLabel,
  type InterviewTypeId,
} from "@/data/hiring/interview-types";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, secondaryButton, textButton } from "@/components/controls/styles";
import { useChanged, useUnsavedGuard } from "@/components/unsaved-work/leaving";
import { deleteInterviewTemplateAction, saveInterviewTemplateAction } from "./actions";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

type Staff = { id: string; name: string };

export function Templates({ templates, staff }: { templates: InterviewTemplate[]; staff: Staff[] }) {
  // null: closed; "new"; else the template being edited.
  const [open, setOpen] = useState<InterviewTemplate | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const editing = open === "new" ? null : open;

  function remove(t: InterviewTemplate) {
    if (!window.confirm(`Delete the template "${t.name}"? Interviews already scheduled don't change.`)) return;
    setError(null);
    startTransition(async () => {
      const result = await deleteInterviewTemplateAction(t.id).catch(() => null);
      if (result?.ok) announceSaved("Template deleted");
      else setError(result ? result.error.message : "Couldn't delete. Check your connection and try again.");
    });
  }

  return (
    <Card
      data-testid="interview-templates"
      title="Templates"
      actions={
        <button type="button" className={secondaryButton} onClick={() => setOpen("new")}>
          New template
        </button>
      }
    >
      {error ? <ErrorBox>{error}</ErrorBox> : null}
      {templates.length === 0 ? (
        <p className="m-0 text-sm text-text-muted">No templates yet.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {templates.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-divider py-3 first:border-t-0" data-testid="interview-template">
              <div className="min-w-0">
                <p className="m-0 break-words font-semibold">{t.name}</p>
                <p className="m-0 break-words text-sm text-text-muted">
                  {[
                    interviewTypeLabel(t.typeId),
                    `${t.lengthMinutes} minutes`,
                    t.interviewerIds.map((id) => staff.find((s) => s.id === id)?.name).filter(Boolean).join(", "),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="flex gap-2">
                <button type="button" className={secondaryButton} onClick={() => setOpen(t)}>
                  Edit<span className="sr-only"> {t.name}</span>
                </button>
                <button type="button" className={textButton} disabled={pending} onClick={() => remove(t)}>
                  Delete<span className="sr-only"> {t.name}</span>
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open !== null} onClose={() => setOpen(null)} title={editing ? "Edit template" : "New template"} testId="template-dialog">
        {open !== null ? <TemplateForm key={editing?.id ?? "new"} template={editing} staff={staff} onClose={() => setOpen(null)} /> : null}
      </Dialog>
    </Card>
  );
}

function TemplateForm({ template, staff, onClose }: { template: InterviewTemplate | null; staff: Staff[]; onClose: () => void }) {
  const [name, setName] = useState(template?.name ?? "");
  const [typeId, setTypeId] = useState<InterviewTypeId>(template?.typeId ?? "video");
  const [length, setLength] = useState(template?.lengthMinutes ?? 60);
  const [place, setPlace] = useState(template ? (template.typeId === "phone" ? formatPhone(template.place) : (template.place ?? "")) : "");
  const [note, setNote] = useState(template?.interviewerNote ?? "");
  const [items, setItems] = useState(template?.scorecardItems.join("\n") ?? "");
  const [chosen, setChosen] = useState(() => new Set(template?.interviewerIds ?? []));
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  const fields = error?.fields ?? {};
  useUnsavedGuard(useChanged({ name, typeId, length, place, note, items, chosen: [...chosen].sort() }) && !pending, template ? "Discard your changes to this template?" : "Discard this new template?");
  const label = "mb-1 block text-sm font-semibold";
  const described = (key: string, hint?: string) => ({
    "aria-invalid": fields[key] ? true : undefined,
    "aria-describedby": [hint, fields[key] ? `template-${key}-error` : null].filter(Boolean).join(" ") || undefined,
  });

  return (
    <form
      className="flex max-h-[calc(100dvh-8rem)] flex-col gap-3 overflow-y-auto pr-1"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const result = await saveInterviewTemplateAction(template?.id ?? null, {
            name,
            typeId,
            lengthMinutes: length,
            place,
            interviewerNote: note,
            scorecardItems: items,
            interviewerIds: [...chosen].filter((id) => staff.some((s) => s.id === id)),
          }).catch(() => null);
          if (result?.ok) {
            announceSaved("Template saved");
            onClose();
          } else setError({ message: result?.error.message ?? COULD_NOT_SAVE, fields: result?.error.fields ?? {} });
        });
      }}
    >
      <div>
        <label htmlFor="template-name" className={label}>
          Name
        </label>
        <input id="template-name" className={inputClass} value={name} maxLength={TEMPLATE_NAME_MAX} onChange={(e) => setName(e.target.value)} {...described("name")} />
        <FieldError id="template-name-error" message={fields.name} />
      </div>
      <fieldset>
        <legend className={label}>Type</legend>
        <div className="flex flex-wrap gap-4">
          {INTERVIEW_TYPES.map((t) => (
            <label key={t.id} className="flex min-h-9 items-center gap-2 max-[759px]:min-h-11">
              <input
                type="radio"
                name="template-type"
                checked={typeId === t.id}
                onChange={() => {
                  setTypeId(t.id);
                  setPlace("");
                }}
              />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={label}>Length</legend>
        <div className="flex flex-wrap gap-4">
          {INTERVIEW_LENGTHS.map((m) => (
            <label key={m} className="flex min-h-9 items-center gap-2 max-[759px]:min-h-11">
              <input type="radio" name="template-length" checked={length === m} onChange={() => setLength(m)} />
              {m} minutes
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <label htmlFor="template-place" className={label}>
          {PLACE_LABEL[typeId]}
        </label>
        <input id="template-place" className={inputClass} value={place} maxLength={500} onChange={(e) => setPlace(e.target.value)} {...described("place", "template-place-hint")} />
        <p id="template-place-hint" className="mt-1 text-[13px] text-text-muted">
          {PLACE_HINT[typeId]}
        </p>
        <FieldError id="template-place-error" message={fields.place} />
      </div>
      <fieldset>
        <legend className={label}>Interviewers</legend>
        {staff.map((s) => (
          <label key={s.id} className="flex min-h-9 items-center gap-2 text-sm max-[759px]:min-h-11">
            <input
              type="checkbox"
              checked={chosen.has(s.id)}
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
        ))}
        <FieldError id="template-interviewerIds-error" message={fields.interviewerIds} />
      </fieldset>
      <div>
        <label htmlFor="template-note" className={label}>
          Notes for interviewers (optional)
        </label>
        <textarea id="template-note" rows={3} className={inputClass} value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} {...described("interviewerNote", "template-note-hint")} />
        <p id="template-note-hint" className="mt-1 text-[13px] text-text-muted">
          Only staff see this.
        </p>
        <FieldError id="template-interviewerNote-error" message={fields.interviewerNote} />
      </div>
      <div>
        <label htmlFor="template-items" className={label}>
          Things to rate (optional)
        </label>
        <textarea id="template-items" rows={3} className={inputClass} value={items} onChange={(e) => setItems(e.target.value)} {...described("scorecardItems", "template-items-hint")} />
        <p id="template-items-hint" className="mt-1 text-[13px] text-text-muted">
          One per line, for the interviewers&apos; scorecard. Left empty, the role&apos;s list is used.
        </p>
        <FieldError id="template-scorecardItems-error" message={fields.scorecardItems} />
      </div>
      {error ? <ErrorBox>{error.message}</ErrorBox> : null}
      <div className="flex justify-end gap-2">
        <button type="button" className={textButton} onClick={onClose} disabled={pending}>
          Cancel
        </button>
        <button type="submit" className={primaryButton} disabled={pending || name.trim() === ""}>
          {pending ? "Saving…" : "Save template"}
        </button>
      </div>
    </form>
  );
}
