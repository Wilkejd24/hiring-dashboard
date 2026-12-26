"use client";

// Reads the calendar and staff when the scheduler opens, and sets the form's starting choices.

import { formatPhone } from "@/data/core/phone-format";
import { useEffect } from "react";
import { loadScheduleDataAction } from "@/app/(staff)/roles/[roleId]/applications/[applicationId]/interview-actions";
import { kindFor } from "./interview-place";
import type { EditInterview } from "./schedule-interview-dialog";
import type { ScheduleFields } from "./use-schedule-fields";

export function useLoadScheduleData({ applicationId, offerAgain, edit, form }: { applicationId: string; offerAgain?: { interviewId: string }; edit?: EditInterview; form: ScheduleFields }) {
  const { setData, setLoadError, initialized, setInitialized, setTypeId, setPlaces, setPlaceKind, setChosen, setCustom, setOfferMode, reload } = form;
  useEffect(() => {
    let cancelled = false;
    loadScheduleDataAction(applicationId, offerAgain?.interviewId ?? edit?.id)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setLoadError(result.error.message);
          return;
        }
        setData(result.data);
        setLoadError(null);
        if (!initialized) {
          setInitialized(true);
          if (!edit) {
            setTypeId("video");
            if (result.data.candidatePhone) setPlaces((p) => ({ ...p, phone: formatPhone(result.data.candidatePhone) }));
            setPlaceKind(kindFor("video", result.data.connected));
            setChosen(new Set([result.data.ownerId]));
            setCustom(!result.data.connected);
            setOfferMode(result.data.connected ? "open" : "slots");
          }
        } else {
          setChosen((current) => new Set([...current, edit?.lockedInterviewerId ?? result.data.ownerId]));
        }
      })
      .catch(() => {
        if (!cancelled) setLoadError("Couldn't open the scheduler. Check your connection and try again.");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [applicationId, reload]);
}
