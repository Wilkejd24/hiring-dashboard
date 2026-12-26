"use client";

// The dialog that adds or edits one piece of committee feedback.

import { useState, useTransition } from "react";
import type { FeedbackItem } from "@/data/access/candidates";
import { churchDate } from "@/data/core/church-date";
import { FEEDBACK_BODY_MAX, FEEDBACK_SOURCE_MAX } from "@/data/hiring/vote-model";
import { editFeedbackAction, recordFeedbackAction } from "../../../committee-actions";
import type { FormState } from "../../../../../../data/access/hiring-action-guard";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

type FeedbackFields = { receivedOn?: string; source?: string; body?: string };

/** E03-REQ-37, 39..41: the date it was received, who it came from and what they said. */
export function FeedbackDialog({ applicationId, entry, onClose }: { applicationId: string; entry: FeedbackItem | null; onClose: () => void }) {
  const [today] = useState(() => churchDate(new Date()));
  const [receivedOn, setReceivedOn] = useState(entry?.receivedOn ?? today);
  const [source, setSource] = useState(entry?.source ?? "");
  const [body, setBody] = useState(entry?.body ?? "");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<FeedbackFields>({});
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged({ receivedOn, source: source.trim(), body: body.trim() }) && !saving, "Discard this unsaved feedback?");

  function save() {
    setError(null);
    setFields({});
    startSaving(async () => {
      let result: FormState;
      try {
        const input = { receivedOn, source, body };
        result = entry ? await editFeedbackAction(entry.id, input) : await recordFeedbackAction(applicationId, input);
      } catch {
        setError(COULD_NOT_SAVE);
        return;
      }
      if (result?.ok) {
        onClose();
        announceSaved("Committee feedback saved");
      } else if (result) {
        const f: FeedbackFields = result.error.fields ?? {};
        setFields(f);
        setError(f.receivedOn || f.source || f.body ? null : result.error.message);
      }
    });
  }

  const ready = receivedOn !== "" && source.trim() !== "" && body.trim() !== "";

  return (
    <Dialog open onClose={() => (saving ? undefined : onClose())} title={entry ? "Edit committee feedback" : "Add committee feedback"} testId="feedback-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && ready) save();
        }}
        noValidate
      >
        <p className="text-sm text-text-muted">Staff only. Never shown on a committee link.</p>
        <div>
          <label htmlFor="feedback-date" className="eyebrow block">
            Received on
          </label>
          <input
            id="feedback-date"
            type="date"
            className={inputClass}
            value={receivedOn}
            max={today}
            required
            disabled={saving}
            onChange={(e) => setReceivedOn(e.target.value)}
            aria-invalid={fields.receivedOn ? true : undefined}
            aria-describedby={fields.receivedOn ? "feedback-date-error" : undefined}
          />
          <FieldError id="feedback-date-error" message={fields.receivedOn} />
        </div>
        <div>
          <label htmlFor="feedback-source" className="eyebrow block">
            From
          </label>
          <input
            id="feedback-source"
            type="text"
            className={inputClass}
            value={source}
            maxLength={FEEDBACK_SOURCE_MAX}
            placeholder="For example, Personnel committee chair"
            disabled={saving}
            onChange={(e) => setSource(e.target.value)}
            aria-invalid={fields.source ? true : undefined}
            aria-describedby={fields.source ? "feedback-source-error" : undefined}
          />
          <FieldError id="feedback-source-error" message={fields.source} />
        </div>
        <div>
          <label htmlFor="feedback-body" className="eyebrow block">
            What they said
          </label>
          <textarea
            id="feedback-body"
            rows={6}
            maxLength={FEEDBACK_BODY_MAX}
            className={inputClass}
            value={body}
            disabled={saving}
            onChange={(e) => setBody(e.target.value)}
            aria-invalid={fields.body ? true : undefined}
            aria-describedby={fields.body ? "feedback-body-error" : undefined}
          />
          <FieldError id="feedback-body-error" message={fields.body} />
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || !ready}>
            {saving ? "Saving…" : "Save feedback"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
