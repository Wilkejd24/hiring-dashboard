import { eq } from "drizzle-orm";
import { recordAuditEvent } from "@/src/core/audit";
import { errorFields } from "@/src/core/log";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType } from "@/src/comms/ics";
import { appBaseUrl, candidateInterviewEmail, eventDescription, interviewSummary, locationText, placeLine, staffInterviewEmail, type InterviewFacts } from "@/src/comms/interview-emails";
import { messageEmail } from "@/src/comms/email-body";
import { queueSystemMessageTx, type QueuedSystemMessage } from "@/src/comms/messages";
import { runAfterResponse } from "@/src/http/after-response";
import { eventIdOf, interviewContextTx, lockInterviewersTx, staffByIdsTx } from "@/src/hiring/interviews";
import {
  isPickable,
  lockInterviewTx,
  offeredInterviewsTx,
  parseNoneWorkNote,
  pickableDays,
  scheduledBusyTx,
  type OfferedInterview,
} from "@/src/hiring/interview-offers";
import { readSchedulingSettingsTx, type SchedulingSettings } from "@/src/hiring/scheduling-settings";
import { interview, interviewInterviewer } from "@/src/hiring/schema";
import { slotWindow, touchesBusy, type BusyInterval } from "@/src/hiring/slots";
import { getDb, type Tx } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { deleteEvent, freeBusy, googleErrorKind, GoogleCalendarError, insertEvent } from "@/src/platform/google-calendar";
import { v7 as uuidv7 } from "uuid";
import { recordCappedRefusal, sendAfterResponse, withApplicantAccess } from "./applicant";
import { calendarStateTx, firstWord, icalUidFor, type CalendarState } from "./interviews";

/**
 * Epic 14, story 14.5 (E14-REQ-42..44): the candidate's side of "pick a time". Every call takes the
 * application from the personal link's cookie, never from the request (INV-8): another application's
 * interview id is "not found". Audit (INV-9, applicant actor): `interview.offer_viewed`,
 * `interview.time_picked`, `interview.none_work` and, on a refusal, `interview.pick_refused` with the
 * rule `taken`, `passed` or `not_offered`: ids, enums and counts only, never a time, a note or an address.
 */

export const PICK_TAKEN = "That time was just taken. Pick another.";
export const PICK_NOT_OFFERED = "These times are no longer open. We'll send new ones if you need them.";

type Context = { ip: string | null; now?: Date };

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
};

export type PickPage = { state: "ok"; offers: PickOffer[] } | { state: "none" } | { state: "refused" };

type Bundle = { offers: OfferedInterview[]; settings: SchedulingSettings; calendar: CalendarState; dbBusy: Map<string, BusyInterval[]> };

const DAY_MS = 86_400_000;

/** The span free/busy and the other interviews are read for: the open window, or from now past the last hand-picked slot. */
function offerSpan(offer: OfferedInterview, now: Date): { from: Date; to: Date } {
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
        busy = [...busy, ...(await freeBusy(span.from, span.to))];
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
    });
  }
  return { state: "ok", offers };
}

// ---------------------------------------------------------------------------
// The pick (E14-REQ-43)

export type PickRule = "taken" | "passed" | "not_offered";

type Picked = { interviewId: string; via: "google" | "ics"; offerMode: "open" | "slots"; fallback: boolean; queued: QueuedSystemMessage; staffSends: StaffSend[]; scheduledBy: string };
type StaffSend = { email: string; subject: string; body: string; invite: string };

export type PickAnswer =
  | { status: 200; body: { ok: true; startsAt: string; via: "google" | "ics" } }
  | { status: 403; body: { ok: false; error: { code: "forbidden"; message: string } } }
  | { status: 404; body: { ok: false; error: { code: "not_found"; message: string } } }
  | { status: 409; body: { ok: false; error: { code: PickRule; message: string } } };

const notFound = (): PickAnswer => ({ status: 404, body: { ok: false, error: { code: "not_found", message: "Not found" } } });

/**
 * E14-REQ-43: the candidate picks `startsAt` of one Offered interview. One transaction: the interview row is
 * locked (`for update`), then the interviewers' advisory locks are taken in user-id order (story 2's
 * `interview-schedule:<id>`), so two picks that share a staff member, or one candidate twice, cannot both win.
 * The pick is refused (nothing saved, `interview.pick_refused` recorded with the rule) when the interview is no
 * longer Offered (`not_offered`), the time has passed (`passed`), is not one of the offered times (`taken`), or is
 * now busy (`taken`): Google's free/busy is re-read, and so are the interviewers' other Scheduled interviews.
 * Otherwise it books as story 2 does: a Google event with Meet (Google invites everyone) when connected, or
 * emailed `.ics` files. IF Google fails the pick is booked by `.ics` and `fallback_at` is set (Needs you tells
 * the hiring manager). The Google call is made while the locks are held.
 */
export async function pickTime(token: string, interviewId: string, startsAt: Date, context: Context): Promise<PickAnswer> {
  const now = context.now ?? new Date();
  const made: { eventId: string | null } = { eventId: null };
  const state: { notFound: boolean; rule: PickRule | null } = { notFound: false, rule: null };
  try {
    const result = await withApplicantAccess<Picked | null>(
      token,
      {
        action: "interview.time_picked",
        details: (r) => ({ interviewId: r.interviewId, via: r.via, offerMode: r.offerMode, fallback: r.fallback }),
      },
      async (tx, actor) => {
        const row = await lockInterviewTx(tx, actor.applicationId, interviewId);
        if (!row) {
          state.notFound = true;
          return null;
        }
        const refuse = (rule: PickRule) => {
          state.rule = rule;
          return null;
        };
        if (row.status !== "offered") return refuse("not_offered");
        if (startsAt.getTime() <= now.getTime()) return refuse("passed");
        const [offer] = await offeredInterviewsTx(tx, actor.applicationId, interviewId);
        if (!offer) return refuse("not_offered");
        const settings = await readSchedulingSettingsTx(tx);
        const calendar = await calendarStateTx(tx);
        if (offer.offerMode === "open" && !calendar.connected) return refuse("taken");
        // Only the offered or open starts can be picked: the working hours, the step, the notice and the window.
        if (!isPickable(pickableDays(offer, settings, now, []), startsAt)) return refuse("taken");

        const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
        const interviewerIds = [...new Set([...offer.interviewerIds, ownerId])];
        await lockInterviewersTx(tx, interviewerIds);

        const endsAt = new Date(startsAt.getTime() + offer.lengthMinutes * 60_000);
        const from = new Date(startsAt.getTime() - settings.bufferMinutes * 60_000);
        const to = new Date(endsAt.getTime() + settings.bufferMinutes * 60_000);
        // The interviewers' other Scheduled interviews, read after the locks (no other pick can add one meanwhile).
        const others = await scheduledBusyTx(tx, interviewerIds, from, to, offer.id);
        if (touchesBusy(startsAt, endsAt, others, settings.bufferMinutes)) return refuse("taken");

        let googleFailed = false;
        if (calendar.connected) {
          try {
            const busy = await freeBusy(from, to);
            if (touchesBusy(startsAt, endsAt, busy, settings.bufferMinutes)) return refuse("taken");
          } catch (error) {
            if (!(error instanceof GoogleCalendarError)) throw error;
            // Open times were never vetted by the hiring manager: without the calendar they can't be booked.
            if (offer.offerMode === "open") return refuse("taken");
            googleFailed = true;
          }
        }

        const context2 = await interviewContextTx(tx, actor.applicationId);
        if (!context2 || context2.outcome) return refuse("not_offered");
        // A deactivated interviewer is not invited (the calendar owner and the person who offered stay).
        const activeIds = new Set((await staffByIdsTx(tx, interviewerIds, { activeOnly: true })).map((s) => s.id));
        const interviewers = (await staffByIdsTx(tx, interviewerIds)).filter((s) => activeIds.has(s.id) || s.id === ownerId || s.id === offer.scheduledBy);
        const [scheduler] = await staffByIdsTx(tx, [offer.scheduledBy]);
        const base = appBaseUrl();
        const facts: InterviewFacts = {
          title: offer.title,
          candidateName: context2.personName,
          roleTitle: context2.roleTitle,
          startsAt,
          lengthMinutes: offer.lengthMinutes,
          placeKind: offer.placeKind,
          place: offer.place,
          meetUrl: null,
          note: offer.note,
        };

        let meetUrl: string | null = null;
        let googleEventId: string | null = null;
        let icalUid = icalUidFor(interviewId);
        let sequence = 0;
        let via: "google" | "ics" = "ics";
        if (calendar.connected && !googleFailed) {
          // A fresh id per attempt: Google refuses to reuse the id of a deleted event.
          const eventId = eventIdOf(uuidv7());
          made.eventId = eventId;
          try {
            const created = await insertEvent({
              id: eventId,
              summary: interviewSummary(facts),
              description: eventDescription(facts, base),
              location: offer.placeKind === "meet" ? null : offer.place,
              start: startsAt,
              end: endsAt,
              attendees: [context2.email ?? "", ...interviewers.filter((s) => s.id !== ownerId).map((s) => s.email)].filter(Boolean),
              meet: offer.placeKind === "meet",
            });
            meetUrl = created.meetUrl;
            icalUid = created.iCalUid;
            sequence = created.sequence;
            googleEventId = eventId;
            via = "google";
          } catch (error) {
            if (!(error instanceof GoogleCalendarError)) throw error;
            googleFailed = true;
            // The answer may have been lost after Google made the event: take it back, telling nobody.
            try {
              await deleteEvent(eventId, "none");
            } catch (inner) {
              const kind = googleErrorKind(inner);
              console.error("interview.google_delete_failed", { kind });
            }
            made.eventId = null;
          }
        }
        const fallback = calendar.connected && googleFailed;

        const at = new Date();
        await tx
          .update(interview)
          .set({
            status: "scheduled",
            startsAt,
            via,
            googleEventId,
            icalUid,
            sequence,
            meetUrl,
            calendarOwnerId: via === "google" ? ownerId : null,
            fallbackAt: fallback ? at : null,
            updatedAt: at,
          })
          .where(eq(interview.id, interviewId));
        if (!offer.interviewerIds.includes(ownerId)) await tx.insert(interviewInterviewer).values({ interviewId, userId: ownerId, createdAt: at });

        const withLink: InterviewFacts = { ...facts, meetUrl };
        const email = candidateInterviewEmail({
          ...withLink,
          firstName: firstWord(context2.personName),
          interviewerNames: interviewers.map((s) => s.name),
          schedulerFirstName: firstWord(scheduler?.name ?? "the church"),
          via,
          ownerEmail: calendar.googleEmail,
          base,
        });
        const organizer = addressOf(process.env.EMAIL_FROM ?? "");
        const invite = (attendeeEmail: string, attendeeName: string): string =>
          buildInvite({
            method: "REQUEST",
            uid: icalUid,
            sequence,
            stamp: at,
            start: startsAt,
            end: endsAt,
            summary: interviewSummary(facts),
            location: locationText(withLink),
            description: eventDescription(facts, base),
            organizerEmail: organizer,
            attendeeEmail,
            attendeeName,
          });
        const queued = await queueSystemMessageTx(
          tx,
          { kind: "system", job: "comms" },
          {
            applicationId: actor.applicationId,
            kind: "interview",
            subject: email.subject,
            body: email.body,
            replyTo: scheduler?.email ?? null,
            ...(via === "ics" && context2.email ? { attachments: [{ filename: ICS_FILENAME, content: invite(context2.email, context2.personName), contentType: icsContentType("REQUEST") }] } : {}),
          },
        );
        if (!queued) return refuse("not_offered");
        const staffSends: StaffSend[] =
          via === "ics"
            ? interviewers.map((s) => {
                const mail = staffInterviewEmail({
                  ...withLink,
                  schedulerName: scheduler?.name ?? "The church",
                  profileUrl: base ? `${base}/roles/${context2.roleId}/applications/${actor.applicationId}` : null,
                });
                return { email: s.email, subject: mail.subject, body: mail.body, invite: invite(s.email, s.name) };
              })
            : [];
        return { interviewId, via, offerMode: offer.offerMode, fallback, queued, staffSends, scheduledBy: offer.scheduledBy };
      },
      { ...context, now },
    );

    if (!result.ok) return { status: 403, body: { ok: false, error: { code: "forbidden", message: "This link no longer works." } } };
    if (!result.value) {
      // A refusal after the event was made (the message could not be queued): take the event back.
      if (made.eventId) {
        try {
          await deleteEvent(made.eventId, "none");
        } catch (inner) {
          const kind = googleErrorKind(inner);
          console.error("interview.google_delete_failed", { kind });
        }
        made.eventId = null;
      }
      if (state.notFound) return notFound();
      const rule = state.rule ?? "taken";
      await recordCappedRefusal(
        context.ip,
        {
          action: "interview.pick_refused",
          recordType: "application",
          recordId: result.actor.applicationId,
          details: { rule, interviewId, applicationId: result.actor.applicationId, linkId: result.actor.linkId, actor: "applicant" },
        },
        now,
      );
      return { status: 409, body: { ok: false, error: { code: rule, message: rule === "not_offered" ? PICK_NOT_OFFERED : PICK_TAKEN } } };
    }
    made.eventId = null;
    const picked = result.value;
    sendAfterResponse([picked.queued]);
    if (picked.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(interviewId, result.actor.applicationId, picked.staffSends));
    return { status: 200, body: { ok: true, startsAt: startsAt.toISOString(), via: picked.via } };
  } catch (error) {
    // The Google event was made but the save failed: take it back, telling nobody.
    if (made.eventId) {
      try {
        await deleteEvent(made.eventId, "none");
      } catch (inner) {
        const kind = googleErrorKind(inner);
        console.error("interview.google_delete_failed", { kind });
      }
    }
    throw error;
  }
}

/** Each staff interviewer's own `.ics` (the not-connected and the fallback paths), through `sendEmail` directly. */
async function sendStaffInvites(interviewId: string, applicationId: string, sends: StaffSend[]): Promise<void> {
  let sent = 0;
  let failed = 0;
  for (const s of sends) {
    try {
      const mail = messageEmail(s.email, s.subject, s.body, process.env.EMAIL_REPLY_TO?.trim() || undefined);
      await sendEmail({ ...mail, attachments: [{ filename: ICS_FILENAME, content: s.invite, contentType: icsContentType("REQUEST") }] });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error("interview.invite_failed", { interviewId, ...errorFields(error) });
    }
  }
  try {
    await recordAuditEvent(getDb(), { actorUserId: null, action: "interview.invites_sent", outcome: "allowed", recordType: "interview", recordId: interviewId, details: { applicationId, sent, failed, actor: "applicant" } });
  } catch (error) {
    console.error("interview.audit_failed", { interviewId, ...errorFields(error) });
  }
}

// ---------------------------------------------------------------------------
// None of these work (E14-REQ-44)

export type NoneWorkAnswer =
  | { status: 200; body: { ok: true } }
  | { status: 400; body: { ok: false; error: { code: "invalid_input"; message: string; fields: { note: string } } } }
  | { status: 403; body: { ok: false; error: { code: "forbidden"; message: string } } }
  | { status: 404; body: { ok: false; error: { code: "not_found"; message: string } } }
  | { status: 409; body: { ok: false; error: { code: "not_offered"; message: string } } };

/** E14-REQ-44: "None of these work", with an optional note of at most 500 characters. The interview stays Offered. */
export async function noneWork(token: string, interviewId: string, rawNote: unknown, context: Context): Promise<NoneWorkAnswer> {
  const now = context.now ?? new Date();
  const parsed = parseNoneWorkNote(rawNote);
  if (!parsed.ok) return { status: 400, body: { ok: false, error: { code: "invalid_input", message: parsed.message, fields: { note: parsed.message } } } };
  const state: { notFound: boolean; refused: boolean; repeat: boolean } = { notFound: false, refused: false, repeat: false };
  const result = await withApplicantAccess<{ interviewId: string; hasNote: boolean } | null>(
    token,
    { action: "interview.none_work", details: (r) => ({ interviewId: r.interviewId, hasNote: r.hasNote }) },
    async (tx: Tx, actor) => {
      const row = await lockInterviewTx(tx, actor.applicationId, interviewId);
      if (!row) {
        state.notFound = true;
        return null;
      }
      if (row.status !== "offered") {
        state.refused = true;
        return null;
      }
      // The same answer again changes nothing and is not recorded again (the audit log can't grow from a repeated post).
      if (row.noneWorkAt && (row.noneWorkNote ?? null) === parsed.note) {
        state.repeat = true;
        return null;
      }
      await tx.update(interview).set({ noneWorkAt: now, noneWorkNote: parsed.note, updatedAt: now }).where(eq(interview.id, interviewId));
      return { interviewId, hasNote: parsed.note !== null };
    },
    { ...context, now },
  );
  if (!result.ok) return { status: 403, body: { ok: false, error: { code: "forbidden", message: "This link no longer works." } } };
  if (result.value) return { status: 200, body: { ok: true } };
  if (state.notFound) return { status: 404, body: { ok: false, error: { code: "not_found", message: "Not found" } } };
  if (state.repeat) return { status: 200, body: { ok: true } };
  await recordCappedRefusal(
    context.ip,
    {
      action: "interview.pick_refused",
      recordType: "application",
      recordId: result.actor.applicationId,
      details: { rule: "not_offered", interviewId, applicationId: result.actor.applicationId, linkId: result.actor.linkId, actor: "applicant" },
    },
    now,
  );
  return { status: 409, body: { ok: false, error: { code: "not_offered", message: PICK_NOT_OFFERED } } };
}
