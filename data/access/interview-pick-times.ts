// The offered interviews and the times a candidate can pick from, read live.

import { placeLine } from "@/data/comms/interview-emails/event-words";
import {
  offeredInterviewsTx,
  pickableDays,
  scheduledBusyTx,
  type OfferedInterview,
} from "@/data/hiring/interview-offers";
import { readSchedulingSettingsTx, type SchedulingSettings } from "@/data/hiring/scheduling-settings";
import { slotWindow, type BusyInterval } from "@/data/hiring/slots";
import { getDb } from "@/data/platform/db";
import { googleErrorKind } from "@/data/platform/google-calendar/errors";
import { teamBusy } from "./team-availability";
import { withApplicantAccess } from "./applicant";
import { calendarStateTx, type CalendarState } from "./interviews";

export type Context = { ip: string | null; now?: Date };

export type PickDay = { date: string; label: string; starts: string[] };

/** One offered interview as the candidate sees it. */
export type PickOffer = {
  id: string;
  title: string;
  lengthMinutes: number;
  /** "Google Meet", an address, "Phone: …" (a plain line). */
  where: string;
  note: string | null;
  offerMode: "open" | "slots";
  windowDays: number;
  days: PickDay[];
  /** "Any of my open times" while the calendar isn't connected: no times can be shown. */
  unavailable: boolean;
  noneWorkSent: boolean;
  /** The time the candidate asked for, waiting for the church to confirm (nothing is booked yet). */
  requested: { startsAt: string; backupStartsAt: string | null; passed: boolean } | null;
};

export type PickPage = { state: "ok"; offers: PickOffer[] } | { state: "none" } | { state: "refused" };

type Bundle = { offers: OfferedInterview[]; settings: SchedulingSettings; calendar: CalendarState; dbBusy: Map<string, BusyInterval[]> };

const DAY_MS = 86_400_000;

/** The span free/busy and the other interviews are read for: the open window, or from now past the last hand-picked slot. */
export function offerSpan(offer: OfferedInterview, now: Date): { from: Date; to: Date } {
  if (offer.offerMode === "open") {
    const { timeMin, timeMax } = slotWindow(now, offer.windowDays);
    return { from: timeMin, to: timeMax };
  }
  const last = offer.slots.reduce((m, s) => Math.max(m, s.getTime()), now.getTime());
  return { from: new Date(now.getTime() - DAY_MS), to: new Date(last + 2 * DAY_MS) };
}

const toDays = (days: ReturnType<typeof pickableDays>): PickDay[] => days.map((d) => ({ date: d.date, label: d.label, starts: d.starts.map((s) => s.toISOString()) }));

/**
 * E14-REQ-42: the Offered interviews of the cookie's application with the times to pick, live. WHILE the
 * calendar is connected, free/busy is read once per offer (an offer with a long window or far-off hand-picked
 * times reads once for its span); the interviewers' other Scheduled interviews are always counted. IF Google
 * fails, the hand-picked times are all listed and the pick re-checks.
 */
export async function getPickTimes(token: string | null | undefined, context: Context): Promise<PickPage> {
  if (!token) return { state: "none" };
  const now = context.now ?? new Date();
  const access = await withApplicantAccess<Bundle | null>(
    token,
    { action: "interview.offer_viewed", details: (b) => ({ offerCount: b.offers.length }), oncePerHourPerLink: true },
    async (tx, actor) => {
      const offers = await offeredInterviewsTx(tx, actor.applicationId);
      if (offers.length === 0) return null;
      const settings = await readSchedulingSettingsTx(tx);
      const calendar = await calendarStateTx(tx);
      const dbBusy = new Map<string, BusyInterval[]>();
      for (const offer of offers) {
        const span = offerSpan(offer, now);
        const staff = [...new Set([...offer.interviewerIds, ...(calendar.connected && calendar.ownerId ? [calendar.ownerId] : [])])];
        dbBusy.set(offer.id, await scheduledBusyTx(tx, staff, span.from, span.to, offer.id));
      }
      return { offers, settings, calendar, dbBusy };
    },
    { ...context, now },
  );
  if (!access.ok) return { state: "refused" };
  const bundle = access.value;
  if (!bundle) return { state: "none" };

  const offers: PickOffer[] = [];
  for (const offer of bundle.offers) {
    let unavailable = offer.offerMode === "open" && !bundle.calendar.connected;
    let busy = bundle.dbBusy.get(offer.id) ?? [];
    let readFailed = false;
    if (bundle.calendar.connected && !unavailable) {
      const span = offerSpan(offer, now);
      try {
        const team = await teamBusy(getDb(), offer.interviewerIds, span.from, span.to);
        busy = [...busy, ...team.owner, ...team.others];
        // E15-REQ-03: open times need every calendar; hand-picked ones were chosen by staff, who see who couldn't be read.
        if (team.unreadable.length > 0 && offer.offerMode === "open") readFailed = true;
      } catch (error) {
        const kind = googleErrorKind(error);
        console.error("interview.free_busy_failed", { kind });
        // Open times can't be vetted without the calendar; hand-picked ones were vetted by the hiring manager.
        if (offer.offerMode === "open") readFailed = true;
      }
    }
    if (readFailed) unavailable = true;
    offers.push({
      id: offer.id,
      title: offer.title,
      lengthMinutes: offer.lengthMinutes,
      where: placeLine({ placeKind: offer.placeKind, place: offer.place, meetUrl: null }),
      note: offer.note,
      offerMode: offer.offerMode,
      windowDays: offer.windowDays,
      days: unavailable ? [] : toDays(pickableDays(offer, bundle.settings, now, busy)),
      unavailable,
      noneWorkSent: offer.noneWorkAt !== null,
      requested:
        offer.status === "requested" && offer.requestedStartsAt
          ? {
              startsAt: offer.requestedStartsAt.toISOString(),
              backupStartsAt: offer.backupStartsAt?.toISOString() ?? null,
              // Still waiting while either time is ahead.
              passed: Math.max(offer.requestedStartsAt.getTime(), offer.backupStartsAt?.getTime() ?? 0) <= now.getTime(),
            }
          : null,
    });
  }
  return { state: "ok", offers };
}
