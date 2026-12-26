"use client";

// What went wrong when booking, and the ways to try again.

import { ErrorBox } from "@/components/forms/form-messages";
import { secondaryButton } from "@/components/controls/styles";
import type { interviewSubmit } from "./interview-submit";
import type { EditInterview } from "./schedule-interview-dialog";
import type { ScheduleFields } from "./use-schedule-fields";

export function ScheduleFailure({
  failure,
  edit,
  pending,
  force,
  warned,
  book,
  useEmailInvites,
}: {
  failure: NonNullable<ScheduleFields["failure"]>;
  edit?: EditInterview;
  pending: boolean;
  force: boolean;
  warned: boolean;
  book: ReturnType<typeof interviewSubmit>["book"];
  useEmailInvites: () => void;
}) {
  return (
    <div role="alert" data-testid="schedule-failure">
      <ErrorBox>{failure.kind === "busy" ? "You're busy then. Book anyway, or pick one of the fresh suggestions." : failure.message}</ErrorBox>
      {failure.kind === "unavailable" || failure.kind === "reconnect" ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {failure.kind === "unavailable" ? (
            <button type="button" className={secondaryButton} data-testid="try-again" disabled={pending} onClick={() => book({ mode: "google", force: force || warned })}>
              Try again
            </button>
          ) : null}
          {edit ? null : (
            <button type="button" className={secondaryButton} data-testid="send-ics-instead" onClick={useEmailInvites}>
              Send email invites instead
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
