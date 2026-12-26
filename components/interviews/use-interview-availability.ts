"use client";

// Which times are open, which start is chosen, and who is busy then.

import { useMemo } from "react";
import { INTERVIEW_LENGTHS } from "@/data/hiring/interview-types";
import { overlapsBusy, suggestSlots, wallToUtc } from "@/data/hiring/slots";
import type { EditInterview } from "./schedule-interview-dialog";
import type { ScheduleFields } from "./use-schedule-fields";

const toBlock = (b: { start: string; end: string }) => ({ start: new Date(b.start), end: new Date(b.end) });

export type InterviewAvailability = ReturnType<typeof useInterviewAvailability>;

export function useInterviewAvailability({ edit, form }: { edit?: EditInterview; form: ScheduleFields }) {
  const { data, emailMode, length, chosen, now, custom, date, time, slot } = form;
  const connected = Boolean(data?.connected) && !emailMode;
  const lengthMinutes = Number(length);
  const lengthOk = (INTERVIEW_LENGTHS as readonly number[]).includes(lengthMinutes) || lengthMinutes === edit?.lengthMinutes;
  const lengthChoices: number[] = edit && !(INTERVIEW_LENGTHS as readonly number[]).includes(edit.lengthMinutes) ? [...INTERVIEW_LENGTHS, edit.lengthMinutes] : [...INTERVIEW_LENGTHS];
  // Story 15.1: the other interviewers ticked. A calendar that couldn't be read is named and never counted as free.
  const colleagues = useMemo(() => data?.staff.filter((s) => s.id !== data.ownerId && chosen.has(s.id)) ?? [], [data, chosen]);
  const unreadable = connected && data?.busy ? colleagues.filter((s) => !data.team[s.id]) : [];
  const ownerBusy = useMemo(() => data?.busy?.map(toBlock) ?? null, [data]);
  const busy = useMemo(() => (ownerBusy ? [...ownerBusy, ...colleagues.flatMap((s) => data?.team[s.id]?.map(toBlock) ?? [])] : null), [ownerBusy, colleagues, data]);
  const days = useMemo(
    () => (data && connected && busy && lengthOk && unreadable.length === 0 ? suggestSlots({ now, busy, settings: data.settings, lengthMinutes }) : []),
    [data, connected, busy, unreadable.length, lengthOk, lengthMinutes, now],
  );

  // The chosen start: a suggestion, or a typed date and time (15-minute steps).
  const customStart = useMemo(() => {
    if (!custom || !date || !/^\d{2}:\d{2}$/.test(time)) return null;
    const [h, m] = time.split(":").map(Number);
    return wallToUtc(date, h * 60 + m);
  }, [custom, date, time]);
  const start = custom ? customStart : slot ? new Date(slot) : null;
  const end = start && lengthOk ? new Date(start.getTime() + lengthMinutes * 60_000) : null;
  // A change would always overlap the interview's own event, so the busy warning is for new bookings only.
  // When changing, only people being added are checked: everyone else's calendar already holds this interview.
  const busyNames =
    connected && start && end
      ? colleagues.filter((s) => !(edit?.interviewerIds ?? []).includes(s.id) && overlapsBusy(start, end, data?.team[s.id]?.map(toBlock) ?? [])).map((s) => s.name)
      : [];
  const ownerBusyThen = Boolean(!edit && connected && ownerBusy && start && end && overlapsBusy(start, end, ownerBusy));
  const busyThen = ownerBusyThen || busyNames.length > 0;
  // A warning on screen (busy, or unreadable) means booking now is the scheduler's own choice.
  const warned = !edit && (busyThen || Boolean(start && unreadable.length > 0));

  return { connected, lengthMinutes, lengthOk, lengthChoices, colleagues, unreadable, ownerBusy, busy, days, start, busyNames, ownerBusyThen, busyThen, warned };
}
