"use client";

import { useState, useTransition } from "react";
import type { ContactItem } from "@/data/access/messages";
import { churchDate, CONTACT_MAX_AGE_DAYS, contactWayLabel, CORRECTION_REASON_MAX_LENGTH, shiftChurchDate } from "@/data/comms/model";
import { formatChurchDate } from "@/components/formatting/format";
import { correctContactAction, type CorrectContactResult } from "../../../message-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";

const CONNECTION = "Couldn't reach the dashboard. Check your connection and try again.";

type Fields = { contactedOn?: string; isDecision?: string; reason?: string };

/**
 * E05-REQ-47, 48 (D12, story 5.5): corrects a logged contact's date or its
 * "This was the decision" tick, with a required reason. The way and the note
 * stay as logged. Offered to the person who logged it and to admins; the
 * server checks again. History keeps the old and new values and the reason.
 */
export function CorrectContactDialog({ open, onClose, contact: c }: { open: boolean; onClose: () => void; contact: ContactItem }) {
  // Today in Chicago when the dialog opens (it mounts on open). The server's check is the authority.
  const [today] = useState(() => churchDate(new Date()));
  const [contactedOn, setContactedOn] = useState(c.contactedOn);
  const [isDecision, setIsDecision] = useState(c.isDecision);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Fields>({});
  const [saving, startSaving] = useTransition();
  useUnsavedGuard(useChanged({ contactedOn, isDecision, reason: reason.trim() }) && open && !saving, "Discard this unsaved correction?");
  const unchanged = contactedOn === c.contactedOn && isDecision === c.isDecision;

  function save() {
    setError(null);
    setFields({});
    startSaving(async () => {
      let result: CorrectContactResult;
      try {
        result = await correctContactAction(c.id, { contactedOn, isDecision, reason });
      } catch {
        setError(CONNECTION);
        return;
      }
      if (result.ok) {
        onClose();
        announceSaved(result.data.changed ? "Contact corrected" : "Nothing changed");
      } else {
        const f: Fields = result.error.fields ?? {};
        setFields(f);
        setError(f.isDecision ?? (f.contactedOn || f.reason ? null : result.error.message));
      }
    });
  }

  return (
    <Dialog open={open} onClose={() => (saving ? undefined : onClose())} title="Correct logged contact" testId="correct-contact-dialog">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving && !unchanged && contactedOn && reason.trim()) save();
        }}
      >
        <p className="text-sm text-text-muted">
          {contactWayLabel(c.way)}, logged for {formatChurchDate(c.contactedOn)}. You can correct the date and whether it was the decision. The history keeps
          the old and new values with your reason.
        </p>
        <div>
          <label htmlFor="correct-contact-date" className="eyebrow block">
            Date
          </label>
          <input
            id="correct-contact-date"
            type="date"
            className={inputClass}
            value={contactedOn}
            // Only a changed date must be within the last year (the server checks the same), so a tick-only
            // correction of an older contact isn't blocked by the browser.
            min={contactedOn === c.contactedOn ? undefined : shiftChurchDate(today, -CONTACT_MAX_AGE_DAYS)}
            max={today}
            required
            disabled={saving}
            onChange={(e) => setContactedOn(e.target.value)}
            aria-invalid={fields.contactedOn ? true : undefined}
            aria-describedby={fields.contactedOn ? "correct-contact-date-error" : undefined}
          />
          <FieldError id="correct-contact-date-error" message={fields.contactedOn} />
        </div>
        <label className="flex items-center gap-1.5 text-base">
          <input type="checkbox" checked={isDecision} disabled={saving} onChange={(e) => setIsDecision(e.target.checked)} />
          This was the decision
        </label>
        <div>
          <label htmlFor="correct-contact-reason" className="eyebrow block">
            Reason
          </label>
          <textarea
            id="correct-contact-reason"
            rows={3}
            maxLength={CORRECTION_REASON_MAX_LENGTH}
            className={inputClass}
            value={reason}
            required
            disabled={saving}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={fields.reason ? true : undefined}
            aria-describedby={fields.reason ? "correct-contact-reason-error" : undefined}
          />
          <FieldError id="correct-contact-reason-error" message={fields.reason} />
        </div>
        {error ? <ErrorBox>{error}</ErrorBox> : null}
        <div className="flex justify-end gap-2">
          <button type="button" className={textButton} disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={saving || unchanged || !contactedOn || reason.trim() === ""}>
            {saving ? "Saving…" : "Save correction"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
