"use client";

// The "Log contact" dialog: records a call, email or conversation with the candidate.

import { useState, useTransition } from "react";
import {
  CONTACT_MAX_AGE_DAYS,
  CONTACT_NOTE_MAX_LENGTH,
  contactWayLabel,
  contactWays,
  churchDate,
  shiftChurchDate,
  type ContactWay,
} from "@/data/comms/model";
import { logContactAction, type LogContactResult } from "../../../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { CONNECTION } from "@/components/forms/connection-error";

type ContactFields = { contactedOn?: string; way?: string; note?: string; isDecision?: string };

/** E05-REQ-28, 30, E05-UJ-3: date (today or earlier), way, an optional note, and "This was the decision". */
export function LogContactDialog({
  open,
  onClose,
  applicationId,
  hasOutcome,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  hasOutcome: boolean;
}) {
  // Today in Chicago when the dialog opens (it mounts on open), so a page left
  // open past midnight still allows today. The server's check is the authority.
  const [today] = useState(() => churchDate(new Date()));
  const [contactedOn, setContactedOn] = useState(today);
  const [way, setWay] = useState<ContactWay>("phone");
  const [note, setNote] = useState("");
  const [isDecision, setIsDecision] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<ContactFields>({});
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged({ contactedOn, way, note: note.trim(), isDecision }) && open && !saving, "Discard this unsaved contact?");

  function save() {
    setError(null);
    setFields({});
    startSaving(async () => {
      let result: LogContactResult;
      try {
        result = await logContactAction(applicationId, { contactedOn, way, note, isDecision });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved("Contact logged");
      } else {
        const f: ContactFields = result.error.fields ?? {};
        setFields(f);
        // Date, way and note show their own messages; the box holds the rest.
        setError(f.isDecision ?? (f.contactedOn || f.way || f.note ? null : result.error.message));
      }
    });
  }

  return (
    <Dialog open={open} onClose={() => (saving ? undefined : onClose())} title="Log contact" testId="log-contact-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && contactedOn) save();
        }}
      >
        <p className="text-sm text-text-muted">A call, an email from your own inbox or a conversation. It resets the no-contact clock.</p>
        <div>
          <label htmlFor="contact-date" className="eyebrow block">
            Date
          </label>
          <input
            id="contact-date"
            type="date"
            className={inputClass}
            value={contactedOn}
            min={shiftChurchDate(today, -CONTACT_MAX_AGE_DAYS)}
            max={today}
            required
            disabled={saving}
            onChange={(e) => setContactedOn(e.target.value)}
            aria-invalid={fields.contactedOn ? true : undefined}
            aria-describedby={fields.contactedOn ? "contact-date-error" : undefined}
          />
          <FieldError id="contact-date-error" message={fields.contactedOn} />
        </div>
        <fieldset>
          <legend id="contact-way-label" className="eyebrow">
            How
          </legend>
          <div
            role="radiogroup"
            aria-labelledby="contact-way-label"
            aria-invalid={fields.way ? true : undefined}
            aria-describedby={fields.way ? "contact-way-error" : undefined}
            className="mt-1 flex flex-col gap-1 text-base"
          >
            {contactWays.map((w) => (
              <label key={w} className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="contact-way"
                  value={w}
                  checked={way === w}
                  disabled={saving}
                  onChange={() => setWay(w)}
                />
                {contactWayLabel(w)}
              </label>
            ))}
          </div>
          <FieldError id="contact-way-error" message={fields.way} />
        </fieldset>
        <div>
          <label htmlFor="contact-note" className="eyebrow block">
            Note (optional)
          </label>
          <textarea
            id="contact-note"
            rows={4}
            maxLength={CONTACT_NOTE_MAX_LENGTH}
            className={inputClass}
            value={note}
            disabled={saving}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={fields.note ? true : undefined}
            aria-describedby={fields.note ? "contact-note-error" : undefined}
          />
          <FieldError id="contact-note-error" message={fields.note} />
        </div>
        <label className="flex items-center gap-1.5 text-base">
          <input type="checkbox" checked={isDecision} disabled={saving} onChange={(e) => setIsDecision(e.target.checked)} />
          This was the decision
        </label>
        {hasOutcome ? null : (
          <p className="-mt-2 text-sm text-text-muted" data-testid="contact-decision-hint">
            No decision is recorded on this application yet.
          </p>
        )}
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || !contactedOn}>
            {saving ? "Saving…" : "Log contact"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
