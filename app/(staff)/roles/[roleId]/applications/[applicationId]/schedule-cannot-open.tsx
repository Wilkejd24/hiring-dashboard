"use client";

// What the scheduler shows instead of the form: no email address, or the calendar couldn't be opened.

import { ErrorBox } from "@/components/forms/form-messages";
import { primaryButton, secondaryButton } from "@/components/controls/styles";

export function NoEmailNotice({ candidateName, onClose }: { candidateName: string; onClose: () => void }) {
  return (
    <div>
      <p className="text-base" data-testid="schedule-no-email">
        {candidateName} has no email address, so there is no way to send an interview invite. Add one under Edit details first.
      </p>
      <div className="mt-4 flex justify-end">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

export function ScheduleLoadFailed({ loadError, onClose, onRetry }: { loadError: string; onClose: () => void; onRetry: () => void }) {
  return (
    <div>
      <ErrorBox>{loadError}</ErrorBox>
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className={secondaryButton} onClick={onClose}>
          Close
        </button>
        <button type="button" className={primaryButton} onClick={onRetry}>
          Try again
        </button>
      </div>
    </div>
  );
}
