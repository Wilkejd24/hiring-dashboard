"use client";

// What the form's buttons do: send times to pick from, book or change the interview, or switch to email invites.

import { announceSaved } from "@/components/display/saved-message";
import { churchDateTime } from "./church-date-time";
import { bookInterviewAction, changeInterviewAction } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/interview-actions";
import type { PlaceKind } from "./interview-place";
import { offerInterviewAction } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/offer-actions";
import type { EditInterview } from "./schedule-interview-dialog";
import type { ScheduleFields } from "./use-schedule-fields";

export function interviewSubmit({
  applicationId,
  onClose,
  offerAgain,
  edit,
  form,
  start,
  lengthMinutes,
  activeKind,
  deliveredBy,
}: {
  applicationId: string;
  onClose: () => void;
  offerAgain?: { interviewId: string };
  edit?: EditInterview;
  form: ScheduleFields;
  start: Date | null;
  lengthMinutes: number;
  activeKind: PlaceKind;
  deliveredBy: "email" | "staff";
}) {
  const {
    title, typeId, places, note, interviewerNote, templateId, chosen, offerMode, windowDays, offerSlots, notify, placeKind,
    setFailure, setFields, startTransition, setSent, setForce, setReload, setEmailMode, setPlaceKind, setCustom, setDate, setTime,
  } = form;

  function offer() {
    setFailure(null);
    setFields({});
    startTransition(async () => {
      let result;
      try {
        result = await offerInterviewAction(applicationId, {
          title,
          typeId: typeId || null,
          lengthMinutes,
          placeKind: activeKind,
          place: activeKind === "meet" ? "" : places[activeKind],
          note,
          interviewerNote,
          templateId: templateId || undefined,
          interviewerIds: [...chosen],
          offerMode,
          windowDays,
          deliveredBy,
          slots: offerMode === "slots" ? offerSlots : [],
          ...(offerAgain ? { interviewId: offerAgain.interviewId } : {}),
        });
      } catch {
        setFailure({ kind: "other", message: "Couldn't send the times. Check your connection and try again." });
        return;
      }
      if (result.ok) {
        if (result.data.link) {
          announceSaved("Times saved");
          setSent(result.data.link);
          return;
        }
        announceSaved("Times sent");
        onClose();
        return;
      }
      setFields(result.error.fields ?? {});
      setFailure({ kind: "other", message: result.error.message });
    });
  }

  function book(options: { mode: "google" | "ics"; force: boolean }) {
    if (!start) return;
    setFailure(null);
    setFields({});
    startTransition(async () => {
      let result;
      try {
        const fieldsToSend = {
          title,
          typeId: typeId || null,
          startsAt: start.toISOString(),
          lengthMinutes,
          placeKind: activeKind,
          place: activeKind === "meet" ? "" : places[activeKind],
          note,
          interviewerNote,
          templateId: templateId || undefined,
          interviewerIds: [...chosen],
        };
        result = edit
          ? await changeInterviewAction(edit.id, { ...fieldsToSend, notify })
          : await bookInterviewAction(applicationId, { ...fieldsToSend, mode: options.mode, force: options.force });
      } catch {
        setFailure({ kind: "other", message: "Couldn't schedule the interview. Check your connection and try again." });
        return;
      }
      if (result.ok) {
        announceSaved(edit ? "Interview changed" : "Interview booked");
        onClose();
        return;
      }
      const code = result.error.code;
      if (code === "busy") {
        setForce(true);
        setFailure({ kind: "busy", message: result.error.message });
        setReload((n) => n + 1);
      } else if (code === "google_unavailable") setFailure({ kind: "unavailable", message: "Google Calendar didn't respond." });
      else if (code === "google_disconnected" || code === "gone" || code === "closed" || code === "google_gone") setFailure({ kind: "other", message: result.error.message });
      else if (code === "google_reconnect") setFailure({ kind: "reconnect", message: result.error.message });
      else {
        setFields(result.error.fields ?? {});
        setFailure({ kind: "other", message: result.error.message });
      }
    });
  }

  function useEmailInvites() {
    setEmailMode(true);
    setFailure(null);
    if (placeKind === "meet") setPlaceKind("video");
    setCustom(true);
    if (start) {
      // Keep the chosen time: typed into the date and time boxes in church time.
      const typed = churchDateTime(start);
      setDate(typed.date);
      setTime(typed.time);
    }
  }

  return { offer, book, useEmailInvites };
}
