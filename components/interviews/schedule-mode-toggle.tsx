"use client";

// The top of the form: book a time or let them pick, and how invites will go out.

import type { ScheduleData } from "@/data/access/interviews";
import { primaryButton, secondaryButton } from "@/components/controls/styles";
import type { EditInterview } from "./schedule-interview-dialog";

export function ScheduleModeToggle({
  offerAgain,
  edit,
  pickMode,
  setPickMode,
  firstName,
  data,
  emailMode,
}: {
  offerAgain?: { interviewId: string };
  edit?: EditInterview;
  pickMode: boolean;
  setPickMode: (value: boolean) => void;
  firstName: string;
  data: ScheduleData;
  emailMode: boolean;
}) {
  return (
    <>
      {offerAgain || edit ? null : <div role="group" aria-label="How to schedule" className="flex flex-wrap gap-2" data-testid="schedule-mode">
        <button type="button" aria-pressed={!pickMode} onClick={() => setPickMode(false)} className={`${pickMode ? secondaryButton : primaryButton} min-h-11`} data-testid="mode-book">
          Book a time
        </button>
        <button type="button" aria-pressed={pickMode} onClick={() => setPickMode(true)} className={`${pickMode ? primaryButton : secondaryButton} min-h-11`} data-testid="mode-pick">
          Let {firstName} pick a time
        </button>
      </div>}

      {!data.connected && !edit ? (
        <p className="text-sm text-text-muted" data-testid="schedule-not-connected">
          {data.reconnectNeeded ? "The calendar needs reconnecting in Settings." : "Google Calendar isn't connected."} Invites go out by email with a calendar file.
        </p>
      ) : emailMode ? (
        <p className="text-sm text-text-muted">Invites will go out by email with a calendar file, not through Google.</p>
      ) : null}
    </>
  );
}
