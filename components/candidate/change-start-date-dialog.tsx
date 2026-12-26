"use client";

import { useState, useTransition } from "react";
import { startDateRange } from "@/data/hiring/start-date";
import { changeStartDateAction } from "@/app/(staff)/roles/onboarding-actions";
import { announceSaved } from "@/components/display/saved-message";
import { Dialog } from "@/components/dialogs/dialog";
import { ErrorBox, FieldError } from "@/components/forms/form-messages";
import { inputClass, primaryButton, textButton } from "@/components/controls/styles";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { COULD_NOT_SAVE } from "@/components/forms/connection-error";

/**
 * Story 8.1 (E08-REQ-07): ⋯ More → Change start date…, for a Hired application. A date and a reason; the history
 * keeps the old and new dates. Unfinished due dates move with it once onboarding tasks exist (story 8.4).
 */
export function ChangeStartDateDialog({
  open,
  onClose,
  applicationId,
  current,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  /** `YYYY-MM-DD`. */
  /** `YYYY-MM-DD`, or "" for an application hired before start dates were asked for. */
  current: string;
}) {
  const [startDate, setStartDate] = useState(current);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<{ message: string; fields: Record<string, string> } | null>(null);
  const [pending, startTransition] = useTransition();
  useUnsavedGuard(useChanged({ startDate, reason: reason.trim() }) && open && !pending, "Discard this unsaved date?");
  const [range] = useState(() => startDateRange());
  const fields = error?.fields ?? {};

  function submit() {
    setError(null);
    startTransition(async () => {
      let result;
      try {
        result = await changeStartDateAction(applicationId, { startDate, reason });
      } catch {
        setError({ message: COULD_NOT_SAVE, fields: {} });
        return;
      }
      if (result?.ok) {
        announceSaved(current ? "Start date changed" : "Start date saved");
        onClose();
      } else if (result) {
        setError({ message: result.error.message, fields: result.error.fields ?? {} });
      }
    });
  }

  return (
    <Dialog open={open} onClose={() => (pending ? undefined : onClose())} title={current ? "Change start date" : "Set start date"} testId="start-date-dialog">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (startDate !== "" && reason.trim() !== "") submit();
        }}
        noValidate
      >
        <label htmlFor="change-start-date" className="mb-1 block text-sm font-semibold">
          New start date
        </label>
        <input
          id="change-start-date"
          type="date"
          value={startDate}
          min={range.min}
          max={range.max}
          disabled={pending}
          aria-invalid={fields.startDate ? true : undefined}
          aria-describedby={fields.startDate ? "change-start-date-error" : undefined}
          onChange={(e) => setStartDate(e.target.value)}
          className={`${inputClass} min-h-11 sm:w-56`}
        />
        <FieldError id="change-start-date-error" message={fields.startDate} />
        <label htmlFor="change-start-reason" className="mt-3 mb-1 block text-sm font-semibold">
          Reason
        </label>
        <textarea
          id="change-start-reason"
          rows={3}
          value={reason}
          disabled={pending}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={fields.reason ? true : undefined}
          aria-describedby={fields.reason ? "change-start-reason-error" : "change-start-reason-hint"}
          className={inputClass}
        />
        <p id="change-start-reason-hint" className="mt-1 text-sm text-text-muted">
          Required. Saved in the history with the old and new dates.
        </p>
        <FieldError id="change-start-reason-error" message={fields.reason} />
        {error && Object.keys(fields).length === 0 ? (
          <div className="mt-3">
            <ErrorBox>{error.message}</ErrorBox>
          </div>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className={textButton} disabled={pending} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={primaryButton} disabled={pending || startDate === "" || reason.trim() === ""}>
            {pending ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
