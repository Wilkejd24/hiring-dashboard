import { and, asc, eq, sql } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { can } from "@/src/identity/permissions";
import { recordSystemEvent, withAccess, type Actor, type UserActor } from "./index";
import { sendAfterResponse } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { staffBaseUrl } from "@/src/core/addresses";
import { recordAuditEvent, type DbOrTx } from "@/src/core/audit";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { user } from "@/src/core/schema";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType, type InviteMethod } from "@/src/comms/ics";
import {
  appBaseUrl,
  eventDescription,
  interviewSummary,
  locationText,
  type InterviewFacts,
} from "@/src/comms/interview-emails/event-words";
import { candidateCancelledEmail, candidateChangedEmail, candidateInterviewEmail } from "@/src/comms/interview-emails/to-candidate";
import {
  staffCancelledEmail,
  staffChangedEmail,
  staffInterviewEmail,
} from "@/src/comms/interview-emails/to-staff";
import { messageEmail } from "@/src/comms/email-body";
import { queueSystemMessageTx, SystemMessageInputError, type QueuedSystemMessage } from "@/src/comms/messages/system-send";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { HiringInputError } from "@/src/hiring/errors";
import { activeStaffTx, lockInterviewersTx, staffByIdsTx } from "@/src/hiring/interview-staff";
import {
  diffInterview,
  interviewerIdsTx,
  lockInterviewTx,
  markCancelledTx,
  updateInterviewTx,
  type ChangedField,
} from "@/src/hiring/interview-changes";
import { eventIdOf, insertInterviewTx, interviewContextTx } from "@/src/hiring/interviews";
import { listInterviewsTx, type InterviewItem } from "@/src/hiring/interview-list";
import {
  parseCancelNote,
  parseInterviewChange,
  parseInterviewInput,
  type InterviewVia,
  type PlaceKind,
} from "@/src/hiring/interview-input";
import { applicationIdSchema } from "@/src/hiring/candidates";
import type { InterviewTemplate } from "@/src/hiring/interview-template-model";
import { listInterviewTemplatesTx } from "@/src/hiring/interview-templates";
import { interviewTypeLabel, readSchedulingSettingsTx, type SchedulingSettings } from "@/src/hiring/scheduling-settings";
import { calendarConnection, interview } from "@/src/hiring/schema";
import { overlapsBusy, slotWindow } from "@/src/hiring/slots";
import { runAfterResponse } from "@/src/http/after-response";
import { getDb } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { offeredInterviewsTx, scheduledBusyTx } from "@/src/hiring/interview-offers";
import { answersTx, requiredInterviewersTx } from "@/src/hiring/interview-answers";
import { calendarsOf, readStaffBusy, teamBusy } from "./team-availability";
import { OFFER_WINDOW_CHOICES } from "@/src/hiring/offer-model";
import { deleteEvent, insertEvent, openEventReader, patchEvent } from "@/src/platform/google-calendar/events"; import { freeBusy } from "@/src/platform/google-calendar/free-busy"; import { googleErrorKind, GoogleCalendarError } from "@/src/platform/google-calendar/errors"; import { isGoogleConfigured } from "@/src/platform/google-calendar/settings";
import { automaticTemplateTx } from "@/src/comms/automatic-templates";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): scheduling an interview through the data
 * access layer. Booking needs `message.send`; the Interviews card needs
 * `candidate.view`. Audit (INV-9): `interview.scheduled` (interview id,
 * application id, `via`, place kind, interviewer count), `interview.invites_sent`
 * (sent and failed counts) and `interview.viewed`. Details hold ids, enums and
 * counts: never an address, a name, a note, an email body or a token.
 */

const BOOK_ACTION = "interview.scheduled";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The same words as `APPLICATION_NOT_FOUND` in candidates.ts (not imported: candidates.ts imports this file). */
const APPLICATION_NOT_FOUND = "This candidate isn't available.";

export const INTERVIEW_CLOSED = "This application has an outcome, so an interview can't be scheduled.";
export const INTERVIEW_NO_EMAIL = "This candidate has no email address, so an interview can't be scheduled.";
export const INTERVIEW_BUSY = "You're busy then.";
export const GOOGLE_DIDNT_RESPOND = "Google Calendar didn't respond.";
export const GOOGLE_NEEDS_RECONNECT = "The calendar needs reconnecting. You can send email invites instead.";

export type CalendarState = {
  /** A connected calendar and the app's Google settings are both in place. */
  connected: boolean;
  /** The calendar was connected but Google refused its token (Settings > Calendar says Reconnect). */
  reconnectNeeded: boolean;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  /** The owner's Google address (what the candidate email says the invite comes from). */
  googleEmail: string | null;
};

export async function calendarStateTx(db: DbOrTx): Promise<CalendarState> {
  const [row] = await db
    .select({
      status: calendarConnection.status,
      connectedBy: calendarConnection.connectedBy,
      googleEmail: calendarConnection.googleEmail,
      ownerName: user.name,
      ownerEmail: user.email,
    })
    .from(calendarConnection)
    .innerJoin(user, eq(user.id, calendarConnection.connectedBy))
    .limit(1);
  const none: CalendarState = { connected: false, reconnectNeeded: false, ownerId: null, ownerName: null, ownerEmail: null, googleEmail: null };
  if (!row) return none;
  return {
    connected: row.status === "connected" && isGoogleConfigured(),
    reconnectNeeded: row.status === "reconnect_needed",
    ownerId: row.connectedBy,
    ownerName: row.ownerName,
    ownerEmail: row.ownerEmail,
    googleEmail: row.googleEmail,
  };
}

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

// ---------------------------------------------------------------------------
// Book (E14-REQ-14, 15, 16)

export type Booked = { interviewId: string; via: InterviewVia; placeKind: PlaceKind; interviewerCount: number; meetPending: boolean };

type Prepared = Booked & { queued: QueuedSystemMessage; staffSends: StaffSend[] };
type StaffSend = { email: string; subject: string; body: string; invite: string; method?: InviteMethod };

/** `interview-<id>@<host of BETTER_AUTH_URL>` (E14-REQ-16). */
export function icalUidFor(interviewId: string): string {
  let host = "localhost";
  try {
    const base = appBaseUrl();
    if (base) host = new URL(base).host;
  } catch {
    // An unusable address falls back to the placeholder host.
  }
  return `interview-${interviewId}@${host}`;
}

export function firstWord(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}

/**
 * E14-REQ-14..16: books an interview. The Google path takes the interviewers'
 * advisory locks, re-reads free/busy, creates the event (Google invites
 * everyone), saves the interview and queues the candidate's "Your interview is
 * booked" in one transaction; a failed save deletes the event. The `.ics` path
 * (not connected, or chosen after Google failed) saves, queues the candidate's
 * email with its `invite.ics` and, after the commit, emails each staff
 * interviewer their own file. Nothing is saved when Google fails.
 */
export async function bookInterview(actor: Actor | null, applicationId: string, raw: unknown): Promise<ActionResult<Booked>> {
  const record = { type: "application", id: applicationId };
  const refused = await permissionFirst<Booked>(actor, "message.send", BOOK_ACTION, record);
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const now = new Date();
  const parsed = parseInterviewInput(raw, now);
  if (!parsed.ok) return fail("invalid_input", "Check the highlighted fields.", parsed.errors);
  const input = parsed.value;
  // Set before the Google insert: any later failure (the commit, the audit row, a lost answer) takes the event back.
  const made: { eventId: string | null } = { eventId: null };
  try {
    const prepared = await withAccess<Prepared | null>(
      actor,
      {
        permission: "message.send",
        action: BOOK_ACTION,
        record: { type: "interview", id: (r) => r.interviewId },
        details: (r) => ({ applicationId, via: r.via, placeKind: r.placeKind, interviewerCount: r.interviewerCount }),
      },
      async (tx, a) => {
        await assertNotArchivedTx(tx, applicationId);
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        if (context.outcome) throw new HiringInputError("closed", INTERVIEW_CLOSED);
        if (!context.email) throw new HiringInputError("no_email", INTERVIEW_NO_EMAIL);

        const typeName = input.typeId ? interviewTypeLabel(input.typeId) : null;
        if (input.typeId && !typeName) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { typeId: "Choose Phone, Video or In person." });
        const calendar = await calendarStateTx(tx);
        const via: InterviewVia = input.mode === "google" && calendar.connected ? "google" : "ics";
        if (via === "ics" && input.placeKind === "meet") {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { placeKind: "Google Meet needs the connected calendar. Choose another place for email invites." });
        }
        const ownerId = via === "google" && calendar.ownerId ? calendar.ownerId : a.userId;
        const interviewerIds = [...new Set([...input.interviewerIds, ownerId])];
        const interviewers = await staffByIdsTx(tx, interviewerIds);
        // Chosen interviewers must be active staff; the calendar owner (or the scheduler) is always in.
        const active = new Set((await staffByIdsTx(tx, input.interviewerIds, { activeOnly: true })).map((s) => s.id));
        const known = new Set(interviewers.filter((s) => s.id === ownerId || active.has(s.id)).map((s) => s.id));
        if (interviewerIds.some((id) => !known.has(id))) {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { interviewerIds: "Choose interviewers from the list." });
        }
        const [scheduler] = await staffByIdsTx(tx, [a.userId]);

        // E14-REQ-14: one lock per interviewer, in id order, held until this transaction ends.
        await lockInterviewersTx(tx, interviewerIds);

        // The same start twice for one application is a double click or a retry after a lost answer.
        const [twin] = await tx
          .select({ id: interview.id })
          .from(interview)
          .where(and(eq(interview.applicationId, applicationId), eq(interview.status, "scheduled"), eq(interview.startsAt, input.startsAt)))
          .limit(1);
        if (twin) throw new HiringInputError("duplicate", "An interview is already booked for this candidate at that time.");

        const interviewId = uuidv7();
        const endsAt = new Date(input.startsAt.getTime() + input.lengthMinutes * 60_000);
        const base = appBaseUrl();
        const staffBase = staffBaseUrl();
        const facts: InterviewFacts = {
          title: input.title,
          typeName,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt: input.startsAt,
          lengthMinutes: input.lengthMinutes,
          placeKind: input.placeKind,
          place: input.place,
          meetUrl: null,
          note: input.note,
        };
        const interviewerNames = interviewers.map((s) => s.name);
        let meetUrl: string | null = null;
        let googleEventId: string | null = null;
        let icalUid = icalUidFor(interviewId);
        let sequence = 0;

        if (via === "google") {
          googleEventId = eventIdOf(interviewId);
          made.eventId = googleEventId;
          try {
            if (!input.force) {
              // E15-REQ-01, 03: every interviewer free, and an unreadable calendar is named, never assumed free.
              const team = await teamBusy(tx, interviewerIds, input.startsAt, endsAt);
              if (overlapsBusy(input.startsAt, endsAt, team.owner)) throw new HiringInputError("busy", INTERVIEW_BUSY);
              if (team.unreadable.length > 0) throw new HiringInputError("busy", `Couldn't read ${calendarsOf(team.unreadable)}.`);
              if (overlapsBusy(input.startsAt, endsAt, team.others)) throw new HiringInputError("busy", `${team.busyNames.join(" and ")} is busy then.`);
              const held = await scheduledBusyTx(tx, interviewerIds, input.startsAt, endsAt, null, true);
              if (held.length > 0) throw new HiringInputError("busy", "Another candidate is holding that time.");
            }
            const created = await insertEvent({
              id: googleEventId,
              summary: interviewSummary(facts),
              description: eventDescription(facts, base),
              location: locationText({ placeKind: input.placeKind, place: input.place, meetUrl: null }),
              start: input.startsAt,
              end: endsAt,
              attendees: [context.email, ...interviewers.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)],
              meet: input.placeKind === "meet",
            });
            meetUrl = created.meetUrl;
            icalUid = created.iCalUid;
            sequence = created.sequence;
          } catch (error) {
            if (error instanceof GoogleCalendarError) {
              throw new HiringInputError(error.kind === "invalid_grant" ? "google_reconnect" : "google_unavailable", error.kind === "invalid_grant" ? GOOGLE_NEEDS_RECONNECT : GOOGLE_DIDNT_RESPOND);
            }
            throw error;
          }
        }

        try {
          await insertInterviewTx(tx, {
            id: interviewId,
            applicationId,
            input,
            typeName,
            via,
            scheduledBy: a.userId,
            calendarOwnerId: via === "google" ? ownerId : null,
            googleEventId,
            icalUid,
            sequence,
            meetUrl,
            interviewerIds,
          });
          const withLink: InterviewFacts = { ...facts, meetUrl };
          const email = candidateInterviewEmail(
            {
              ...withLink,
              firstName: firstWord(context.personName),
              interviewerNames,
              schedulerFirstName: firstWord(scheduler?.name ?? a.name),
              via,
              ownerEmail: calendar.googleEmail,
              base,
            },
            await automaticTemplateTx(tx, "interview_booked"),
          );
          const organizer = addressOf(process.env.EMAIL_FROM ?? "");
          const invite = (attendeeEmail: string, attendeeName: string): string =>
            buildInvite({
              method: "REQUEST",
              uid: icalUid,
              sequence,
              stamp: now,
              start: input.startsAt,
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
              applicationId,
              kind: "interview",
              subject: email.subject,
              body: email.body,
              replyTo: scheduler?.email ?? a.email,
              ...(via === "ics" ? { attachments: [{ filename: ICS_FILENAME, content: invite(context.email, context.personName), contentType: icsContentType("REQUEST") }] } : {}),
            },
          );
          if (!queued) throw new HiringInputError("no_email", INTERVIEW_NO_EMAIL);
          const staffSends: StaffSend[] =
            via === "ics"
              ? interviewers.filter((s) => s.hiring).map((s) => {
                  const mail = staffInterviewEmail({
                    ...withLink,
                    schedulerName: scheduler?.name ?? a.name,
                    profileUrl: staffBase ? `${staffBase}/roles/${context.roleId}/applications/${applicationId}` : null,
                  });
                  return { email: s.email, subject: mail.subject, body: mail.body, invite: invite(s.email, s.name) };
                })
              : [];
          return {
            interviewId,
            via,
            placeKind: input.placeKind,
            interviewerCount: interviewerIds.length,
            meetPending: via === "google" && input.placeKind === "meet" && !meetUrl,
            queued,
            staffSends,
          };
        } catch (error) {
          // The event was made but the save failed: take it back, without telling anyone (E14-REQ-14).
          if (googleEventId) {
            try {
              await deleteEvent(googleEventId, "none");
            } catch (inner) {
              const kind = googleErrorKind(inner);
              console.error("interview.google_delete_failed", { kind });
            }
          }
          throw error;
        }
      },
    );
    if (!prepared) return fail("not_found", APPLICATION_NOT_FOUND);
    sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as UserActor, prepared.interviewId, prepared.staffSends));
    const { interviewId, via, placeKind, interviewerCount, meetPending } = prepared;
    return ok({ interviewId, via, placeKind, interviewerCount, meetPending });
  } catch (error) {
    if (made.eventId) {
      try {
        await deleteEvent(made.eventId, "none");
      } catch (inner) {
        const kind = googleErrorKind(inner);
        console.error("interview.google_delete_failed", { kind });
      }
    }
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long. Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}

/**
 * Story 19.1: takes anyone who has lost hiring access off the Google event without telling anybody, before a change or
 * a cancel that Google would otherwise email them about. The event itself is unchanged.
 */
async function dropSilently(eventId: string, facts: InterviewFacts, base: string | null, attendees: (string | null)[]): Promise<void> {
  await patchEvent(eventId, {
    summary: interviewSummary(facts),
    description: eventDescription(facts, base),
    location: locationText({ ...facts, meetUrl: null }),
    start: facts.startsAt,
    end: new Date(facts.startsAt.getTime() + facts.lengthMinutes * 60_000),
    attendees: attendees.filter((e): e is string => Boolean(e)),
    meet: "keep",
    requestId: `${eventId}-drop`,
    sendUpdates: "none",
  });
}

/** E14-REQ-16: each staff interviewer's own `.ics`, through `sendEmail` directly (not rows in Messages). A failure is logged by interview id only. */
async function sendStaffInvites(actor: UserActor, interviewId: string, sends: StaffSend[]): Promise<void> {
  let sent = 0;
  let failed = 0;
  for (const s of sends) {
    try {
      const mail = messageEmail(s.email, s.subject, s.body, actor.email);
      await sendEmail({ ...mail, attachments: [{ filename: ICS_FILENAME, content: s.invite, contentType: icsContentType(s.method ?? "REQUEST") }] });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error("interview.invite_failed", { interviewId, ...errorFields(error) });
    }
  }
  try {
    await recordAuditEvent(getDb(), {
      actorUserId: actor.userId,
      action: "interview.invites_sent",
      outcome: "allowed",
      recordType: "interview",
      recordId: interviewId,
      details: { sent, failed },
    });
  } catch (error) {
    console.error("interview.audit_failed", { interviewId, ...errorFields(error) });
  }
}

// ---------------------------------------------------------------------------
// The Interviews card (E14-REQ-18)

export type InterviewsView = {
  /** Story 15.3: who a scheduler may put in an interviewer's place. */
  replaceWith?: { id: string; name: string }[];
  items: InterviewItem[];
  /** No calendar connection row at all: a Google-made interview then says its changes won't reach Google. */
  calendarDisconnected: boolean;
  /** Story 14.3 (E14-REQ-20, 22, 24): who may change or cancel, and what the card needs to say. */
  /** The application these belong to (the row actions need it). */
  applicationId?: string;
  canManage?: boolean;
  reconnectNeeded?: boolean;
  /** The application has an outcome (recorded, not reopened). */
  hasOutcome?: boolean;
};

/** E14-REQ-18: the application's interviews. Needs `candidate.view`; event `interview.listed` with the count. */
export async function listInterviews(actor: Actor | null, applicationId: string, now: Date = new Date()): Promise<InterviewsView> {
  const view = await withAccess<InterviewsView>(
    actor,
    { permission: "candidate.view", action: "interview.listed", record: { type: "application", id: applicationId }, details: (v) => ({ count: v.items.length }) },
    async (tx, a) => {
      const none = { canManage: false, reconnectNeeded: false, hasOutcome: false };
      const items = await listInterviewsTx(tx, applicationId, now);
      if (items.length === 0) return { items, applicationId, calendarDisconnected: false, ...none };
      const [row] = await tx.select({ id: calendarConnection.id, status: calendarConnection.status }).from(calendarConnection).limit(1);
      const context = await interviewContextTx(tx, applicationId);
      // E15-REQ-21: who has and hasn't answered each pending request with two or more on it.
      const canManage = can(a, "message.send");
      let replaceWith: { id: string; name: string }[] = [];
      if (items.some((i) => i.offer?.requested)) {
        const calendar = await calendarStateTx(tx);
        for (const item of items) {
          const requested = item.offer?.requested;
          if (!requested) continue;
          const [offer] = await offeredInterviewsTx(tx, applicationId, item.id);
          if (!offer) continue;
          const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
          const required = await requiredInterviewersTx(tx, offer, ownerId);
          if (required.length < 2) continue;
          const answers = await answersTx(tx, item.id, requested.at);
          requested.group = required.map((s) => ({ userId: s.id, name: s.name, answer: answers.get(s.id) ?? null, isMe: s.id === a.userId, replaceable: canManage && s.id !== ownerId && offer.interviewerIds.includes(s.id) }));
          if (canManage) replaceWith = (await activeStaffTx(tx)).filter((s) => s.id !== ownerId && !offer.interviewerIds.includes(s.id)).map((s) => ({ id: s.id, name: s.name }));
        }
      }
      return {
        replaceWith,
        items,
        applicationId,
        calendarDisconnected: !row,
        canManage,
        reconnectNeeded: row?.status === "reconnect_needed",
        hasOutcome: Boolean(context?.outcome),
      };
    },
  );
  return view;
}

// ---------------------------------------------------------------------------
// Purge and delete candidate (E14-REQ-19)

/**
 * After a purge or a delete-candidate commits: deletes each future Google event
 * with `sendUpdates=none`, so nobody is notified (cancelling an interview is the
 * way to tell people), when a calendar is connected. A failure is logged
 * (`interview.google_delete_failed`, the error's kind only) and never thrown.
 */
export async function deleteGoogleEventsAfterCommit(eventIds: string[]): Promise<void> {
  if (eventIds.length === 0) return;
  let connected = false;
  try {
    connected = (await calendarStateTx(getDb())).connected;
  } catch (error) {
    const kind = googleErrorKind(error);
    console.error("interview.google_delete_failed", { kind });
    return;
  }
  if (!connected) return;
  for (const id of eventIds) {
    try {
      await deleteEvent(id, "none");
    } catch (error) {
      const kind = googleErrorKind(error);
      console.error("interview.google_delete_failed", { kind });
    }
  }
}

// ---------------------------------------------------------------------------
// Story 14.3: change (E14-REQ-20), cancel (E14-REQ-21), the Reconnect rule (E14-REQ-22)

const CHANGE_ACTION = "interview.changed";
const CANCEL_ACTION = "interview.cancelled";
export const INTERVIEW_GONE = "This interview can't be changed any more.";
export const INTERVIEW_CHANGE_CLOSED = "This application has an outcome, so the interview can't be changed. You can still cancel it.";
export const INTERVIEW_NEEDS_RECONNECT = "Reconnect Google Calendar to change this interview.";
export const INTERVIEW_CANCEL_NEEDS_RECONNECT = "Reconnect Google Calendar to cancel this interview.";
export const INTERVIEW_NOT_CONNECTED = "Google Calendar isn't connected, so this interview can't be changed here.";
export const INTERVIEW_EVENT_GONE = "This event was deleted in Google Calendar. The next check will mark the interview Cancelled.";

export type Changed = { interviewId: string; via: InterviewVia; changed: ChangedField[]; added: number; removed: number; emailed: boolean; meetPending: boolean };
type ChangePrepared = Changed & { applicationId: string; queued: QueuedSystemMessage | null; staffSends: StaffSend[] };

const SIGNIFICANT: ChangedField[] = ["time", "length", "place", "interviewers"];

function googleFailure(error: unknown, reconnectMessage: string): never {
  if (error instanceof GoogleCalendarError) {
    if (error.kind === "invalid_grant") throw new HiringInputError("google_reconnect", reconnectMessage);
    if (error.kind === "not_found") throw new HiringInputError("google_gone", INTERVIEW_EVENT_GONE);
    throw new HiringInputError("google_unavailable", GOOGLE_DIDNT_RESPOND);
  }
  throw error;
}

/**
 * E14-REQ-20: changes a Scheduled, not yet ended interview. The `interview` row is locked first, then the interviewers'
 * advisory locks (old and new). The database is written, the candidate's email is queued, and last the Google event is
 * patched (`sendUpdates=all`, or `none` for a quiet title or note change), so a Google failure saves nothing. A `.ics`
 * interview raises `sequence` once and emails new files after the commit. Nothing here emails from a change made in Google.
 */
export async function changeInterview(actor: Actor | null, interviewId: string, raw: unknown): Promise<ActionResult<Changed>> {
  const record = { type: "interview", id: interviewId };
  const refused = await permissionFirst<Changed>(actor, "message.send", CHANGE_ACTION, record);
  if (refused) return refused;
  const now = new Date();
  try {
    const prepared = await withAccess<ChangePrepared | null>(
      actor,
      {
        permission: "message.send",
        action: CHANGE_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, via: r.via, changed: r.changed, added: r.added, removed: r.removed, emailed: r.emailed }),
      },
      async (tx, a) => {
        const row = await lockInterviewTx(tx, interviewId);
        if (!row) return null;
        const via = row.via;
        if (row.status !== "scheduled" || !via || !row.startsAt || row.startsAt.getTime() + row.lengthMinutes * 60_000 <= now.getTime()) {
          throw new HiringInputError("gone", INTERVIEW_GONE);
        }
        const applicationId = row.applicationId;
        await assertNotArchivedTx(tx, applicationId);
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        if (context.outcome) throw new HiringInputError("closed", INTERVIEW_CHANGE_CLOSED);
        const parsed = parseInterviewChange(raw, now, { via, startsAt: row.startsAt, lengthMinutes: row.lengthMinutes });
        if (!parsed.ok) throw new HiringInputError("invalid_input", "Check the highlighted fields.", parsed.errors);
        const input = parsed.value;

        const calendar = await calendarStateTx(tx);
        if (via === "google") {
          if (calendar.reconnectNeeded) throw new HiringInputError("google_reconnect", INTERVIEW_NEEDS_RECONNECT);
          if (!calendar.connected) throw new HiringInputError("google_disconnected", INTERVIEW_NOT_CONNECTED);
        } else if (input.placeKind === "meet") {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { placeKind: "Google Meet needs the connected calendar. Choose another place for email invites." });
        }

        const ownerId = row.calendarOwnerId ?? row.scheduledBy;
        const oldIds = await interviewerIdsTx(tx, interviewId);
        const interviewerIds = [...new Set([...input.interviewerIds, ownerId])].sort();
        const everyone = await staffByIdsTx(tx, interviewerIds);
        const active = new Set((await staffByIdsTx(tx, interviewerIds, { activeOnly: true })).map((s) => s.id));
        const known = new Set(everyone.map((s) => s.id));
        // Someone already on the interview stays valid even if since deactivated; a new one must be active staff.
        if (interviewerIds.some((id) => !known.has(id) || !(oldIds.includes(id) || id === ownerId || active.has(id)))) {
          throw new HiringInputError("invalid_input", "Check the highlighted fields.", { interviewerIds: "Choose interviewers from the list." });
        }
        await lockInterviewersTx(tx, [...oldIds, ...interviewerIds]);

        if (row.startsAt.getTime() !== input.startsAt.getTime()) {
          const [twin] = await tx
            .select({ id: interview.id })
            .from(interview)
            .where(and(eq(interview.applicationId, applicationId), eq(interview.status, "scheduled"), eq(interview.startsAt, input.startsAt), sql`${interview.id} <> ${interviewId}::uuid`))
            .limit(1);
          if (twin) throw new HiringInputError("duplicate", "An interview is already booked for this candidate at that time.");
        }

        const diff = diffInterview(
          { title: row.title, startsAt: row.startsAt, lengthMinutes: row.lengthMinutes, placeKind: row.placeKind, place: row.place, note: row.note, interviewerIds: oldIds },
          { title: input.title, startsAt: input.startsAt, lengthMinutes: input.lengthMinutes, placeKind: input.placeKind, place: input.place, note: input.note, interviewerIds },
        );
        const base: ChangePrepared = { interviewId, applicationId, via, changed: diff.fields, added: diff.added.length, removed: diff.removed.length, emailed: false, meetPending: false, queued: null, staffSends: [] };
        // Epic 16 story 6: the interviewers' notes are staff-only, so changing them alone tells nobody.
        if (diff.fields.length === 0) {
          if (row.interviewerNote !== input.interviewerNote) {
            await tx.update(interview).set({ interviewerNote: input.interviewerNote, updatedAt: now }).where(eq(interview.id, interviewId));
          }
          return base;
        }

        const loud = diff.fields.some((f) => SIGNIFICANT.includes(f)) || input.notify;
        const timeMoved = diff.fields.includes("time") || diff.fields.includes("length");
        const [scheduler] = await staffByIdsTx(tx, [a.userId]);
        const endsAt = new Date(input.startsAt.getTime() + input.lengthMinutes * 60_000);
        const oldEnd = new Date(row.startsAt.getTime() + row.lengthMinutes * 60_000);
        const baseUrl = appBaseUrl();
        const facts: InterviewFacts = {
          title: input.title,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt: input.startsAt,
          lengthMinutes: input.lengthMinutes,
          placeKind: input.placeKind,
          place: input.placeKind === "meet" ? null : input.place,
          meetUrl: null,
          note: input.note,
        };
        const sequence = via === "ics" && loud ? row.sequence + 1 : row.sequence;
        const icalUid = row.icalUid ?? icalUidFor(interviewId);
        let meetUrl = input.placeKind === "meet" ? row.meetUrl : null;
        let finalSequence = sequence;
        let meetPending = false;

        await updateInterviewTx(tx, interviewId, input, { sequence, meetUrl, interviewerIds });

        let queued: QueuedSystemMessage | null = null;
        const staffSends: StaffSend[] = [];
        const names = everyone.map((s) => s.name);
        const organizer = addressOf(process.env.EMAIL_FROM ?? "");
        const invite = (method: InviteMethod, email: string, name: string, start: Date, end: Date): string =>
          buildInvite({
            method,
            uid: icalUid,
            sequence,
            stamp: now,
            start,
            end,
            summary: interviewSummary(facts),
            location: locationText({ ...facts, meetUrl }),
            description: eventDescription(facts, baseUrl),
            organizerEmail: organizer,
            attendeeEmail: email,
            attendeeName: name,
          });
        if (loud && context.email) {
          const mail = candidateChangedEmail(
            {
              ...facts,
              meetUrl,
              firstName: firstWord(context.personName),
              interviewerNames: names,
              schedulerFirstName: firstWord(scheduler?.name ?? a.name),
              via,
              ownerEmail: calendar.googleEmail,
              base: baseUrl,
              was: timeMoved ? { startsAt: row.startsAt, lengthMinutes: row.lengthMinutes } : null,
            },
            await automaticTemplateTx(tx, timeMoved ? "interview_moved" : "interview_changed"),
          );
          queued = await queueSystemMessageTx(
            tx,
            { kind: "system", job: "comms" },
            {
              applicationId,
              kind: "interview",
              subject: mail.subject,
              body: mail.body,
              replyTo: scheduler?.email ?? a.email,
              ...(via === "ics" ? { attachments: [{ filename: ICS_FILENAME, content: invite("REQUEST", context.email, context.personName, input.startsAt, endsAt), contentType: icsContentType("REQUEST") }] } : {}),
            },
          );
        }
        if (via === "ics" && loud) {
          const staffBase = staffBaseUrl();
          const profileUrl = staffBase ? `${staffBase}/roles/${context.roleId}/applications/${applicationId}` : null;
          const staffFacts = { ...facts, schedulerName: scheduler?.name ?? a.name, profileUrl };
          const remainingChanged = diff.fields.some((f) => f !== "interviewers");
          for (const s of everyone.filter((p) => p.hiring)) {
            if (diff.added.includes(s.id)) {
              const mail = staffInterviewEmail(staffFacts);
              staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: invite("REQUEST", s.email, s.name, input.startsAt, endsAt), method: "REQUEST" });
            } else if (remainingChanged) {
              const mail = staffChangedEmail(staffFacts);
              staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: invite("REQUEST", s.email, s.name, input.startsAt, endsAt), method: "REQUEST" });
            }
          }
          const gone = await staffByIdsTx(tx, diff.removed);
          for (const s of gone.filter((p) => p.hiring)) {
            const mail = staffCancelledEmail({ schedulerName: scheduler?.name ?? a.name, candidateName: context.personName, roleTitle: context.roleTitle, startsAt: row.startsAt, removedOnly: true });
            staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: invite("CANCEL", s.email, s.name, row.startsAt, oldEnd), method: "CANCEL" });
          }
        }

        if (via === "google" && row.googleEventId) {
          const meet = input.placeKind === "meet" ? (row.placeKind === "meet" ? "keep" : "add") : row.placeKind === "meet" ? "remove" : "keep";
          try {
            const before = await staffByIdsTx(tx, oldIds);
            if (before.some((s) => !s.hiring && s.id !== ownerId)) {
              const was = { ...facts, title: row.title, startsAt: row.startsAt, lengthMinutes: row.lengthMinutes, placeKind: row.placeKind, place: row.place, meetUrl: row.meetUrl, note: row.note };
              await dropSilently(row.googleEventId, was, baseUrl, [context.email, ...before.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)]);
            }
            const patched = await patchEvent(row.googleEventId, {
              summary: interviewSummary(facts),
              description: eventDescription(facts, baseUrl),
              location: locationText({ placeKind: input.placeKind, place: input.place, meetUrl: null }),
              start: input.startsAt,
              end: endsAt,
              attendees: [context.email, ...everyone.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)].filter((e): e is string => Boolean(e)),
              meet,
              requestId: `${row.googleEventId}-${row.sequence + 1}`,
              sendUpdates: loud ? "all" : "none",
            });
            finalSequence = patched.sequence;
            if (meet === "add") {
              meetUrl = patched.meetUrl;
              meetPending = !patched.meetUrl;
            }
            if (meet !== "keep" || patched.sequence !== sequence) {
              await updateInterviewTx(tx, interviewId, input, { sequence: finalSequence, meetUrl, interviewerIds });
            }
          } catch (error) {
            googleFailure(error, INTERVIEW_NEEDS_RECONNECT);
          }
        }
        return { ...base, emailed: loud, meetPending, queued, staffSends };
      },
    );
    if (!prepared) return fail("not_found", "This interview isn't available.");
    if (prepared.queued) sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as UserActor, prepared.interviewId, prepared.staffSends));
    const { interviewId: id, via, changed, added, removed, emailed, meetPending } = prepared;
    return ok({ interviewId: id, via, changed, added, removed, emailed, meetPending });
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "The email to the candidate is too long. Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}

export type Cancelled = { interviewId: string; via: InterviewVia; emailed: boolean; googleDeleted: boolean; googleAlsoNeeded: boolean };
type CancelPrepared = Cancelled & { applicationId: string; queued: QueuedSystemMessage | null; staffSends: StaffSend[] };

/**
 * E14-REQ-21 (and the disconnected-calendar rule, John 2026-12-16): cancels a Scheduled, not yet ended interview.
 * Google: `events.delete` with `sendUpdates=all` (404 and 410 count as already gone). `.ics`: `sequence` + 1 and a
 * `METHOD:CANCEL` file to everyone. With no calendar connected a Google interview is cancelled in the app only
 * (`googleAlsoNeeded`). Reconnect needed refuses. The candidate always gets the cancelled email, with the note.
 * An outcome on the application does not stop a cancel.
 */
export async function cancelInterview(actor: Actor | null, interviewId: string, rawNote: unknown): Promise<ActionResult<Cancelled>> {
  const record = { type: "interview", id: interviewId };
  const refused = await permissionFirst<Cancelled>(actor, "message.send", CANCEL_ACTION, record);
  if (refused) return refused;
  const note = parseCancelNote(rawNote);
  if (!note.ok) return fail("invalid_input", note.message, { note: note.message });
  const now = new Date();
  try {
    const prepared = await withAccess<CancelPrepared | null>(
      actor,
      {
        permission: "message.send",
        action: CANCEL_ACTION,
        record: { type: "interview", id: interviewId },
        details: (r) => ({ applicationId: r.applicationId, via: r.via, emailed: r.emailed, googleDeleted: r.googleDeleted }),
      },
      async (tx, a) => {
        const row = await lockInterviewTx(tx, interviewId);
        if (!row) return null;
        const via = row.via;
        if (row.status !== "scheduled" || !via || !row.startsAt || row.startsAt.getTime() + row.lengthMinutes * 60_000 <= now.getTime()) {
          throw new HiringInputError("gone", "This interview can't be cancelled any more.");
        }
        const applicationId = row.applicationId;
        const context = await interviewContextTx(tx, applicationId);
        if (!context) return null;
        const calendar = await calendarStateTx(tx);
        if (via === "google" && calendar.reconnectNeeded) throw new HiringInputError("google_reconnect", INTERVIEW_CANCEL_NEEDS_RECONNECT);
        const appOnly = via === "google" && !calendar.connected;
        const oldIds = await interviewerIdsTx(tx, interviewId);
        await lockInterviewersTx(tx, oldIds);
        const sequence = via === "ics" ? row.sequence + 1 : row.sequence;
        await markCancelledTx(tx, interviewId, { userId: a.userId, note: note.value, sequence }, now);

        const [scheduler] = await staffByIdsTx(tx, [a.userId]);
        const baseUrl = appBaseUrl();
        const endsAt = new Date(row.startsAt.getTime() + row.lengthMinutes * 60_000);
        const facts: InterviewFacts = {
          title: row.title,
          candidateName: context.personName,
          roleTitle: context.roleTitle,
          startsAt: row.startsAt,
          lengthMinutes: row.lengthMinutes,
          placeKind: row.placeKind,
          place: row.place,
          meetUrl: row.meetUrl,
          note: row.note,
        };
        const icalUid = row.icalUid ?? icalUidFor(interviewId);
        const organizer = addressOf(process.env.EMAIL_FROM ?? "");
        const cancelFile = (email: string, name: string): string =>
          buildInvite({
            method: "CANCEL",
            uid: icalUid,
            sequence,
            stamp: now,
            start: row.startsAt as Date,
            end: endsAt,
            summary: interviewSummary(facts),
            location: locationText(facts),
            description: eventDescription(facts, baseUrl),
            organizerEmail: organizer,
            attendeeEmail: email,
            attendeeName: name,
          });
        let queued: QueuedSystemMessage | null = null;
        if (context.email) {
          const mail = candidateCancelledEmail(
            {
              firstName: firstWord(context.personName),
              roleTitle: context.roleTitle,
              startsAt: row.startsAt,
              note: note.value,
              schedulerFirstName: firstWord(scheduler?.name ?? a.name),
              via,
              base: baseUrl,
            },
            await automaticTemplateTx(tx, "interview_cancelled"),
          );
          queued = await queueSystemMessageTx(
            tx,
            { kind: "system", job: "comms" },
            {
              applicationId,
              kind: "interview",
              subject: mail.subject,
              body: mail.body,
              replyTo: scheduler?.email ?? a.email,
              ...(via === "ics" ? { attachments: [{ filename: ICS_FILENAME, content: cancelFile(context.email, context.personName), contentType: icsContentType("CANCEL") }] } : {}),
            },
          );
        }
        const staffSends: StaffSend[] = [];
        if (via === "ics") {
          for (const s of (await staffByIdsTx(tx, oldIds)).filter((p) => p.hiring)) {
            const mail = staffCancelledEmail({ schedulerName: scheduler?.name ?? a.name, candidateName: context.personName, roleTitle: context.roleTitle, startsAt: row.startsAt, removedOnly: false });
            staffSends.push({ email: s.email, subject: mail.subject, body: mail.body, invite: cancelFile(s.email, s.name), method: "CANCEL" });
          }
        }
        let googleDeleted = false;
        if (via === "google" && !appOnly && row.googleEventId) {
          try {
            const ownerId = row.calendarOwnerId ?? row.scheduledBy;
            const on = await staffByIdsTx(tx, oldIds);
            if (on.some((s) => !s.hiring && s.id !== ownerId)) {
              await dropSilently(row.googleEventId, facts, baseUrl, [context.email, ...on.filter((s) => s.id !== ownerId && s.hiring).map((s) => s.email)]);
            }
            await deleteEvent(row.googleEventId, "all");
            googleDeleted = true;
          } catch (error) {
            googleFailure(error, INTERVIEW_CANCEL_NEEDS_RECONNECT);
          }
        }
        return { interviewId, applicationId, via, emailed: queued !== null, googleDeleted, googleAlsoNeeded: appOnly, queued, staffSends };
      },
    );
    if (!prepared) return fail("not_found", "This interview isn't available.");
    if (prepared.queued) sendAfterResponse([prepared.queued]);
    if (prepared.staffSends.length > 0) runAfterResponse(() => sendStaffInvites(actor as UserActor, prepared.interviewId, prepared.staffSends));
    const { interviewId: id, via, emailed, googleDeleted, googleAlsoNeeded } = prepared;
    return ok({ interviewId: id, via, emailed, googleDeleted, googleAlsoNeeded });
  } catch (error) {
    if (error instanceof SystemMessageInputError) return fail("invalid_input", "Shorten the note.", { note: "Shorten the note." });
    return hiringResult(error);
  }
}

// ---------------------------------------------------------------------------
// Changes made in Google (E14-REQ-23)

export type SyncCounts = { checked: number; moved: number; cancelled: number; failed: number };

const SYNC_BATCH = 100;

/**
 * E14-REQ-23, D14-7, D14-10: the tick's 15-minute check. Each Scheduled Google interview whose end is still ahead is read
 * with one access token for the run. An event cancelled or gone cancels the interview; a new time is stored. Neither
 * emails anyone. The columns `google_change`, `google_change_at` and `google_checked_at` are story 14.4's to show.
 * With no connected calendar it does nothing. `invalid_grant` stops the run (the connection is already marked).
 */
export async function runInterviewSync(now: Date): Promise<SyncCounts> {
  const counts: SyncCounts = { checked: 0, moved: 0, cancelled: 0, failed: 0 };
  const db = getDb();
  if (!(await calendarStateTx(db)).connected) return counts;
  const rows = await db
    .select({ id: interview.id, eventId: interview.googleEventId, createdAt: interview.createdAt })
    .from(interview)
    .where(
      and(
        eq(interview.status, "scheduled"),
        eq(interview.via, "google"),
        sql`${interview.googleEventId} is not null`,
        sql`${interview.startsAt} + (${interview.lengthMinutes} * interval '1 minute') > ${now.toISOString()}::timestamptz`,
      ),
    )
    .orderBy(sql`${interview.googleCheckedAt} asc nulls first`, asc(interview.startsAt), asc(interview.id))
    .limit(SYNC_BATCH);
  if (rows.length > 0) {
    let read: Awaited<ReturnType<typeof openEventReader>> | null = null;
    try {
      read = await openEventReader();
    } catch (error) {
      counts.failed = rows.length;
      const kind = googleErrorKind(error);
      console.error("interview.sync_failed", { kind });
    }
    // Read first, then apply. Several events all "gone" at once means the connection now points at another Google
    // account or calendar, not that every interview was deleted: nothing is cancelled then.
    const reads: { r: (typeof rows)[number]; event: Awaited<ReturnType<NonNullable<typeof read>>>; startedAt: Date }[] = [];
    for (const r of read ? rows : []) {
      if (!read || !r.eventId) continue;
      const startedAt = new Date();
      try {
        reads.push({ r, event: await read(r.eventId), startedAt });
      } catch (error) {
        counts.failed += 1;
        const kind = googleErrorKind(error);
        console.error("interview.sync_failed", { interviewId: r.id, kind });
        if (kind === "invalid_grant") break;
      }
    }
    const [conn] = await db.select({ connectedAt: calendarConnection.connectedAt }).from(calendarConnection).limit(1);
    const allGone = reads.length >= 2 && reads.every((x) => x.event === null);
    if (allGone) {
      counts.failed += reads.length;
      console.error("interview.sync_failed", { kind: "all_events_gone", count: reads.length });
    }
    for (const { r, event, startedAt } of allGone ? [] : reads) {
      counts.checked += 1;
      try {
        await db.transaction(async (tx) => {
          const row = await lockInterviewTx(tx, r.id);
          // A person changed or cancelled it while we read: their version wins, the next run checks again.
          if (!row || row.status !== "scheduled" || !row.startsAt || row.updatedAt.getTime() > startedAt.getTime()) return;
          // An event that isn't found on a calendar connected after the interview was booked may belong to another
          // Google account: not proof it was deleted, so nothing is cancelled (it is only marked checked).
          if (!event && conn && r.createdAt.getTime() < conn.connectedAt.getTime()) {
            await tx.update(interview).set({ googleCheckedAt: now }).where(eq(interview.id, r.id));
            return;
          }
          if (!event || event.status === "cancelled") {
            await markCancelledTx(tx, r.id, { userId: null, note: null, googleChange: true }, now);
            await tx.update(interview).set({ googleCheckedAt: now }).where(eq(interview.id, r.id));
            counts.cancelled += 1;
            return;
          }
          const set: Partial<typeof interview.$inferInsert> = { googleCheckedAt: now };
          const oldEnd = row.startsAt.getTime() + row.lengthMinutes * 60_000;
          if (event.start.getTime() !== row.startsAt.getTime() || event.end.getTime() !== oldEnd) {
            set.startsAt = event.start;
            set.lengthMinutes = Math.min(1440, Math.max(1, Math.round((event.end.getTime() - event.start.getTime()) / 60_000)));
            set.googleChange = "moved";
            set.googleChangeAt = now;
            set.googleChangeDismissedAt = null;
            counts.moved += 1;
          }
          if (row.placeKind === "meet" && event.meetUrl && event.meetUrl !== row.meetUrl) set.meetUrl = event.meetUrl;
          if (event.sequence !== row.sequence) set.sequence = event.sequence;
          await tx.update(interview).set(set).where(eq(interview.id, r.id));
        });
      } catch (error) {
        counts.failed += 1;
        console.error("interview.sync_failed", { interviewId: r.id, ...errorFields(error) });
      }
    }
  }
  try {
    await db.transaction((tx) => recordSystemEvent(tx, { kind: "system", job: "comms" }, { action: "interview.synced", record: { type: "interview", id: null }, details: { ...counts } }));
  } catch (error) {
    console.error("interview.audit_failed", errorFields(error));
  }
  return counts;
}
