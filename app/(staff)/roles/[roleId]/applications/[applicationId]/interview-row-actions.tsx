"use client";

import { useRef, useState } from "react";
import { CancelInterviewDialog } from "./cancel-interview-dialog";
import { ScheduleInterviewDialog, type EditInterview } from "@/components/interviews/schedule-interview-dialog";
import { secondaryButton, textButton } from "@/components/controls/styles";

/**
 * Epic 14, story 14.3 (E14-REQ-20, 22, 24): the actions on one Scheduled interview's row: Change and Cancel interview, or
 * "Still scheduled · cancel?" once the application has an outcome. A Google interview whose calendar needs reconnecting
 * shows the Reconnect message instead. Only users who may send messages are given this component.
 */
export function InterviewRowActions({
  applicationId,
  edit,
  when,
  canChange,
  reconnect,
  outcomePrompt,
}: {
  applicationId: string;
  edit: EditInterview;
  when: string;
  /** Change is offered (not when an outcome is recorded, the calendar is disconnected or needs reconnecting). */
  canChange: boolean;
  /** Google interview, calendar needs reconnecting: Change and Cancel are off. */
  reconnect: boolean;
  /** The application has an outcome and the interview has not started. */
  outcomePrompt: boolean;
}) {
  const [changing, setChanging] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  if (reconnect) {
    return (
      <p className="m-0 text-sm" data-testid="interview-reconnect">
        <a href="/settings/calendar" className="font-semibold text-accent underline underline-offset-4">
          Reconnect Google Calendar to change this interview
        </a>
      </p>
    );
  }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2" data-testid="interview-actions">
      {outcomePrompt ? (
        <button ref={cancelButton} type="button" className={textButton} onClick={() => setCancelling(true)} data-testid="interview-outcome-prompt">
          Still scheduled · cancel?
        </button>
      ) : null}
      {canChange ? (
        <button ref={changeButton} type="button" className={secondaryButton} onClick={() => setChanging(true)} data-testid="change-interview">
          Change
        </button>
      ) : null}
      {!outcomePrompt ? (
        <button ref={cancelButton} type="button" className={secondaryButton} onClick={() => setCancelling(true)} data-testid="cancel-interview">
          Cancel interview
        </button>
      ) : null}
      {changing ? (
        <ScheduleInterviewDialog
          open
          onClose={() => {
            setChanging(false);
            changeButton.current?.focus();
          }}
          applicationId={applicationId}
          stageName={edit.title}
          candidateName="the candidate"
          hasEmail
          edit={edit}
        />
      ) : null}
      {cancelling ? (
        <CancelInterviewDialog
          open
          onClose={() => {
            setCancelling(false);
            cancelButton.current?.focus();
          }}
          interviewId={edit.id}
          title={edit.title}
          when={when}
        />
      ) : null}
    </div>
  );
}
