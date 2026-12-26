"use client";

// The Schedule interview dialog, also used to change an interview or offer new times.

import { Dialog } from "@/components/dialogs/dialog";
import type { PlaceKind } from "./interview-place";
import { ScheduleForm } from "./schedule-interview-form";

/** Story 14.3 (E14-REQ-20): Change opens this dialog with an interview's current values. */
export type EditInterview = {
  id: string;
  title: string;
  startsAt: Date;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  note: string | null;
  interviewerNote: string | null;
  interviewerIds: string[];
  /** The calendar owner (Google) or the scheduler (`.ics`): always an interviewer. */
  lockedInterviewerId: string;
  via: "google" | "ics";
};

/**
 * Epic 14, story 14.2 (E14-REQ-10..15): Schedule interview. Suggested times come
 * from the connected calendar's free/busy (read when the dialog opens) and the
 * scheduling settings, through the pure `suggestSlots`. Times are church time,
 * labelled "Central Time". Without a connected calendar, or after Google fails,
 * the same booking goes out as emailed calendar files.
 */
export function ScheduleInterviewDialog({
  open,
  onClose,
  applicationId,
  stageName,
  candidateName,
  hasEmail,
  offerAgain,
  edit,
}: {
  open: boolean;
  onClose: () => void;
  applicationId: string;
  stageName: string;
  candidateName: string;
  hasEmail: boolean;
  /** Story 14.5: offer new times for this Offered interview (pick mode only). */
  offerAgain?: { interviewId: string };
  /** Change mode (story 14.3): the interview's current values. */
  edit?: EditInterview;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={offerAgain ? "Offer new times" : edit ? "Change interview" : "Schedule interview"}
      testId={offerAgain ? "offer-again-dialog" : edit ? "change-interview-dialog" : "schedule-interview-dialog"}
    >
      {open ? <ScheduleForm applicationId={applicationId} stageName={stageName} candidateName={candidateName} hasEmail={hasEmail} onClose={onClose} edit={edit} offerAgain={offerAgain} /> : null}
    </Dialog>
  );
}
