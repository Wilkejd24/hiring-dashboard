/** The one message written for everyone in the batch: template, subject, body and a preview for one candidate. */
import type { Dispatch, SetStateAction } from "react";
import { FILL_INS } from "@/data/comms/fill-ins";
import { BODY_MAX_LENGTH, SUBJECT_MAX_LENGTH } from "@/data/comms/model";
import { FieldError } from "@/components/forms/form-messages";
import { inputClass } from "@/components/controls/styles";
import type { Fields, Recipient, Template } from "./decision-batch-model";

type Draft = { templateId: string; subject: string; body: string };

export function DecisionMessageCard({
  templates,
  draft,
  setDraft,
  onTemplate,
  fields,
  sending,
  preview,
  previewed,
  previewable,
  onPreviewFor,
}: {
  templates: Template[];
  draft: Draft;
  setDraft: Dispatch<SetStateAction<Draft>>;
  onTemplate: (templateId: string) => void;
  fields: Fields;
  sending: boolean;
  preview: { subject: string; body: string } | null;
  previewed: Recipient | undefined;
  previewable: Recipient[];
  onPreviewFor: (applicationId: string) => void;
}) {
  const { templateId, subject, body } = draft;
  return (
    <div className="flex flex-col gap-3 rounded-(--radius-lg) border border-border bg-surface p-5 shadow-card max-[759px]:p-4" data-testid="decision-message">
      <h2 className="text-lg">Message</h2>
      <div>
        <label htmlFor="decision-template" className="eyebrow block">
          Template
        </label>
        <select id="decision-template" className={inputClass} value={templateId} disabled={sending} onChange={(e) => onTemplate(e.target.value)}>
          <option value="">No template</option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="decision-subject" className="eyebrow block">
          Subject
        </label>
        <input
          id="decision-subject"
          className={inputClass}
          value={subject}
          maxLength={SUBJECT_MAX_LENGTH}
          disabled={sending}
          onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
          aria-invalid={fields.subject ? true : undefined}
          aria-describedby={fields.subject ? "decision-subject-error" : undefined}
        />
        <FieldError id="decision-subject-error" message={fields.subject} />
      </div>
      <div>
        <label htmlFor="decision-body" className="eyebrow block">
          Message
        </label>
        <textarea
          id="decision-body"
          rows={12}
          maxLength={BODY_MAX_LENGTH}
          className={inputClass}
          value={body}
          disabled={sending}
          onChange={(e) => setDraft({ ...draft, body: e.target.value })}
          aria-invalid={fields.body ? true : undefined}
          aria-describedby={fields.body ? "decision-body-error" : "decision-fill-ins"}
        />
        <FieldError id="decision-body-error" message={fields.body} />
        <p id="decision-fill-ins" className="mt-1 text-sm text-text-muted">
          Edit once for everyone. Fill-ins are filled for each candidate: {FILL_INS.join(", ")}.
        </p>
      </div>
      {preview && previewed ? (
        <div className="rounded-(--radius) border border-border bg-surface-subtle p-3" data-testid="decision-preview">
          <label htmlFor="decision-preview-for" className="eyebrow block">
            Preview for
          </label>
          <select id="decision-preview-for" className={inputClass} value={previewed.applicationId} onChange={(e) => onPreviewFor(e.target.value)}>
            {previewable.map((r) => (
              <option key={r.applicationId} value={r.applicationId}>
                {r.personName}
              </option>
            ))}
          </select>
          <p className="mt-2 font-bold break-words" data-testid="decision-preview-subject">
            {preview.subject}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm" data-testid="decision-preview-body">
            {preview.body}
          </p>
        </div>
      ) : null}
    </div>
  );
}
