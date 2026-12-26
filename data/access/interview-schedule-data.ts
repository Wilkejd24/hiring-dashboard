// What the Schedule interview dialog needs when it opens.

import { type Actor, type UserActor } from "./index";
import { permissionFirst } from "./roles";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { activeStaffTx } from "@/data/hiring/interview-staff";
import { interviewContextTx } from "@/data/hiring/interviews";
import { applicationIdSchema } from "@/data/hiring/candidates";
import type { InterviewTemplate } from "@/data/hiring/interview-template-model";
import { listInterviewTemplatesTx } from "@/data/hiring/interview-templates";
import { readSchedulingSettingsTx, type SchedulingSettings } from "@/data/hiring/scheduling-settings";
import { slotWindow } from "@/data/hiring/slots";
import { getDb } from "@/data/platform/db";
import { scheduledBusyTx } from "@/data/hiring/interview-offers";
import { readStaffBusy } from "./team-availability";
import { OFFER_WINDOW_CHOICES } from "@/data/hiring/offer-model";
import { freeBusy } from "@/data/platform/google-calendar/free-busy";
import { googleErrorKind, GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { APPLICATION_NOT_FOUND, UUID } from "./interview-refusals";
import { calendarStateTx } from "./interview-calendar-state";

// ---------------------------------------------------------------------------
// The dialog's data (E14-REQ-11, 12)

export type ScheduleData = {
  connected: boolean;
  reconnectNeeded: boolean;
  /** The calendar owner (connected) or the scheduler (not connected): always an interviewer. */
  ownerId: string;
  ownerName: string;
  /** The signed-in user: the locked interviewer when invites go by email. */
  schedulerId: string;
  settings: SchedulingSettings;
  /** The busy blocks over the lookahead window, or null when Google couldn't be read. */
  busy: { start: string; end: string }[] | null;
  /** Story 15.1: each other staff member's busy blocks by id; null when their calendar can't be read. Empty without the calendar. */
  team: Record<string, { start: string; end: string }[] | null>;
  staff: { id: string; name: string }[];
  /** Epic 16 story 6: setups a new interview can start from. */
  templates: InterviewTemplate[];
  /** The candidate's phone, to prefill a phone interview. */
  candidatePhone: string | null;
};

const isoBlock = (b: { start: Date; end: Date }) => ({ start: b.start.toISOString(), end: b.end.toISOString() });

/** What the Schedule interview dialog needs when it opens. Reads free/busy while the calendar is connected. */
export async function loadScheduleData(actor: Actor | null, applicationId: string, exceptInterviewId: string | null = null): Promise<ActionResult<ScheduleData>> {
  const refused = await permissionFirst<ScheduleData>(actor, "message.send", "interview.form_viewed", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const who = actor as UserActor;
  const db = getDb();
  const calendar = await calendarStateTx(db);
  const settings = await db.transaction((tx) => readSchedulingSettingsTx(tx));
  const staff = await db.transaction((tx) => activeStaffTx(tx));
  const templates = await db.transaction((tx) => listInterviewTemplatesTx(tx));
  const context = await db.transaction((tx) => interviewContextTx(tx, applicationId));
  let busy: ScheduleData["busy"] = null;
  let reconnectNeeded = calendar.reconnectNeeded;
  let connected = calendar.connected;
  const team: ScheduleData["team"] = {};
  if (calendar.connected) {
    const { timeMin, timeMax } = slotWindow(new Date(), Math.max(settings.lookaheadDays, ...OFFER_WINDOW_CHOICES));
    try {
      busy = (await freeBusy(timeMin, timeMax)).map(isoBlock);
      const others = staff.filter((s) => s.id !== calendar.ownerId);
      for (const [id, read] of await readStaffBusy(db, others, timeMin, timeMax)) team[id] = read.busy?.map(isoBlock) ?? null;
      // E15-REQ-11: times a candidate holds (first choice and backup) aren't suggested for another interview.
      const except = exceptInterviewId && UUID.test(exceptInterviewId) ? exceptInterviewId : null;
      for (const person of staff) {
        const held = (await db.transaction((tx) => scheduledBusyTx(tx, [person.id], timeMin, timeMax, except, true))).map(isoBlock);
        if (person.id === calendar.ownerId) busy.push(...held);
        else team[person.id]?.push(...held);
      }
    } catch (error) {
      if (error instanceof GoogleCalendarError && error.kind === "invalid_grant") {
        connected = false;
        reconnectNeeded = true;
      } else {
        const kind = googleErrorKind(error);
        console.error("interview.free_busy_failed", { kind });
      }
    }
  }
  return ok({
    connected,
    reconnectNeeded,
    ownerId: connected && calendar.ownerId ? calendar.ownerId : who.userId,
    ownerName: connected && calendar.ownerName ? calendar.ownerName : who.name,
    schedulerId: who.userId,
    settings,
    busy,
    team,
    staff: staff.map((s) => ({ id: s.id, name: s.name })),
    templates,
    candidatePhone: context?.phone ?? null,
  });
}
