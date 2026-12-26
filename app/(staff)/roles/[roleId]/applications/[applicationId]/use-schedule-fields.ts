"use client";

// Everything typed or chosen in the Schedule interview form, and the warning before it is thrown away.

import { formatPhone } from "@/data/core/phone-format";
import { useState, useTransition } from "react";
import type { ScheduleData } from "@/data/access/interviews";
import { INTERVIEW_LENGTH_DEFAULT } from "@/data/hiring/interview-types";
import { OFFER_WINDOW_DEFAULT } from "@/data/hiring/offer-model";
import { useUnsavedGuard, useChanged } from "@/components/unsaved-work/leaving";
import { churchDateTime } from "./church-date-time";
import { churchAddress, type PlaceKind } from "./interview-place";
import type { EditInterview } from "./schedule-interview-dialog";

type Failure = { kind: "busy" | "unavailable" | "reconnect" | "other"; message: string } | null;

export type ScheduleFields = ReturnType<typeof useScheduleFields>;

export function useScheduleFields({ stageName, offerAgain, edit }: { stageName: string; offerAgain?: { interviewId: string }; edit?: EditInterview }) {
  const [data, setData] = useState<ScheduleData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  const [title, setTitle] = useState(edit?.title ?? stageName);
  const [typeId, setTypeId] = useState<string>("");
  const [length, setLength] = useState(edit ? String(edit.lengthMinutes) : String(INTERVIEW_LENGTH_DEFAULT));
  const [placeKind, setPlaceKind] = useState<PlaceKind>(edit?.placeKind ?? "in_person");
  const [places, setPlaces] = useState<Record<"in_person" | "phone" | "video", string>>({
    in_person: edit?.placeKind === "in_person" ? (edit.place ?? "") : churchAddress(),
    phone: edit?.placeKind === "phone" ? formatPhone(edit.place) : "",
    video: edit?.placeKind === "video" ? (edit.place ?? "") : "",
  });
  const [phoneBlur, setPhoneBlur] = useState<string | null>(null);
  const [note, setNote] = useState(edit?.note ?? "");
  const [interviewerNote, setInterviewerNote] = useState(edit?.interviewerNote ?? "");
  const [templateId, setTemplateId] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set(edit?.interviewerIds ?? []));
  const [slot, setSlot] = useState<string | null>(null);
  const [custom, setCustom] = useState(Boolean(edit));
  const [date, setDate] = useState(edit ? churchDateTime(edit.startsAt).date : "");
  const [time, setTime] = useState(edit ? churchDateTime(edit.startsAt).time : "");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [emailMode, setEmailMode] = useState(edit?.via === "ics");
  const [notify, setNotify] = useState(false);
  const [force, setForce] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const [reload, setReload] = useState(0);
  const [initialized, setInitialized] = useState(false);
  // Story 14.5: "Let <first name> pick a time" offers times instead of booking one.
  const [pickMode, setPickMode] = useState(Boolean(offerAgain));
  const [offerMode, setOfferMode] = useState<"open" | "slots">("slots");
  const [windowDays, setWindowDays] = useState<number>(OFFER_WINDOW_DEFAULT);
  const [offerSlots, setOfferSlots] = useState<string[]>([]);
  const [sent, setSent] = useState<{ url: string; roleTitle: string } | null>(null);
  // What the scheduler filled in itself is no one's work: the form is compared with how it stood once that was done.
  const values = { title, typeId, length, placeKind, places, note, interviewerNote, templateId, chosen: [...chosen].sort(), slot, custom, date, time, notify, offerMode, windowDays, offerSlots };
  const [filled, setFilled] = useState<typeof values | null>(null);
  if (initialized && filled === null) setFilled(values);
  useUnsavedGuard(useChanged(values, filled ?? values) && sent === null && !pending, edit ? "Discard your changes to this interview?" : "Discard this unsaved interview?");

  return {
    data, setData, loadError, setLoadError, now, title, setTitle, typeId, setTypeId, length, setLength, placeKind, setPlaceKind, places, setPlaces,
    phoneBlur, setPhoneBlur, note, setNote, interviewerNote, setInterviewerNote, templateId, setTemplateId, chosen, setChosen, slot, setSlot,
    custom, setCustom, date, setDate, time, setTime, expanded, setExpanded, emailMode, setEmailMode, notify, setNotify, force, setForce,
    failure, setFailure, fields, setFields, pending, startTransition, reload, setReload, initialized, setInitialized, pickMode, setPickMode,
    offerMode, setOfferMode, windowDays, setWindowDays, offerSlots, setOfferSlots, sent, setSent,
  };
}
