import { and, eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { withAccess, type Actor, type UserActor } from "./index";
import { sendAfterResponse } from "./applicant";
import { hiringResult, permissionFirst } from "./roles";
import { recordAuditEvent, type DbOrTx } from "@/src/core/audit";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { user } from "@/src/core/schema";
import { buildInvite, addressOf, ICS_FILENAME, icsContentType } from "@/src/comms/ics";
import { appBaseUrl, candidateInterviewEmail, eventDescription, interviewSummary, locationText, staffInterviewEmail, type InterviewFacts } from "@/src/comms/interview-emails";
import { messageEmail } from "@/src/comms/email-body";
import { queueSystemMessageTx, SystemMessageInputError, type QueuedSystemMessage } from "@/src/comms/messages";
import { assertNotArchivedTx } from "@/src/hiring/archive";
import { HiringInputError } from "@/src/hiring/errors";
import {
  activeStaffTx,
  eventIdOf,
  insertInterviewTx,
  interviewContextTx,
  listInterviewsTx,
  lockInterviewersTx,
  parseInterviewInput,
  staffByIdsTx,
  type InterviewItem,
  type InterviewVia,
  type PlaceKind,
} from "@/src/hiring/interviews";
import { applicationIdSchema } from "@/src/hiring/candidates";
import { readSchedulingSettingsTx, type SchedulingSettings } from "@/src/hiring/scheduling-settings";
import { calendarConnection, interview } from "@/src/hiring/schema";
import { overlapsBusy, slotWindow } from "@/src/hiring/slots";
import { runAfterResponse } from "@/src/http/after-response";
import { getDb } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { deleteEvent, freeBusy, googleErrorKind, GoogleCalendarError, insertEvent, isGoogleConfigured } from "@/src/platform/google-calendar";

/**
 * Epic 14, story 14.2 (E14-REQ-10..19): scheduling an interview through the data
 * access layer. Booking needs `message.send`; the Interviews card needs
 * `candidate.view`. Audit (INV-9): `interview.scheduled` (interview id,
 * application id, `via`, place kind, interviewer count), `interview.invites_sent`
 * (sent and failed counts) and `interview.viewed`. Details hold ids, enums and
 * counts: never an address, a name, a note, an email body or a token.
 */

const BOOK_ACTION = "interview.scheduled";
/** The same words as `APPLICATION_NOT_FOUND` in candidates.ts (not imported: candidates.ts imports this file). */
const APPLICATION_NOT_FOUND = "This candidate isn't available.";

export const INTERVIEW_CLOSED = "This application has an outcome, so an interview can't be scheduled.";
export const INTERVIEW_NO_EMAIL = "This candidate has no email address, so an interview can't be scheduled.";
export const INTERVIEW_BUSY = "You're busy then.";
export const GOOGLE_DIDNT_RESPOND = "Google Calendar didn't respond.";
export const GOOGLE_NEEDS_RECONNECT = "The calendar needs reconnecting. You can send email invites instead.";

type CalendarState = {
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

async function calendarStateTx(db: DbOrTx): Promise<CalendarState> {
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
  staff: { id: string; name: string }[];
};

/** What the Schedule interview dialog needs when it opens. Reads free/busy while the calendar is connected. */
export async function loadScheduleData(actor: Actor | null, applicationId: string): Promise<ActionResult<ScheduleData>> {
  const refused = await permissionFirst<ScheduleData>(actor, "message.send", "interview.form_viewed", { type: "application", id: applicationId });
  if (refused) return refused;
  if (!applicationIdSchema.safeParse(applicationId).success) return fail("not_found", APPLICATION_NOT_FOUND);
  const who = actor as UserActor;
  const db = getDb();
  const calendar = await calendarStateTx(db);
  const settings = await db.transaction((tx) => readSchedulingSettingsTx(tx));
  const staff = await db.transaction((tx) => activeStaffTx(tx));
  let busy: ScheduleData["busy"] = null;
  let reconnectNeeded = calendar.reconnectNeeded;
  let connected = calendar.connected;
  if (calendar.connected) {
    const { timeMin, timeMax } = slotWindow(new Date(), settings.lookaheadDays);
    try {
      busy = (await freeBusy(timeMin, timeMax)).map((b) => ({ start: b.start.toISOString(), end: b.end.toISOString() }));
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
    staff: staff.map((s) => ({ id: s.id, name: s.name })),
  });
}

// ---------------------------------------------------------------------------
// Book (E14-REQ-14, 15, 16)

export type Booked = { interviewId: string; via: InterviewVia; placeKind: PlaceKind; interviewerCount: number; meetPending: boolean };

type Prepared = Booked & { queued: QueuedSystemMessage; staffSends: StaffSend[] };
type StaffSend = { email: string; subject: string; body: string; invite: string };

/** `interview-<id>@<host of BETTER_AUTH_URL>` (E14-REQ-16). */
function icalUidFor(interviewId: string): string {
  let host = "localhost";
  try {
    const base = appBaseUrl();
    if (base) host = new URL(base).host;
  } catch {
    // An unusable address falls back to the placeholder host.
  }
  return `interview-${interviewId}@${host}`;
}

function firstWord(name: string): string {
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

        let typeName: string | null = null;
        if (input.typeId) {
          const type = (await readSchedulingSettingsTx(tx)).interviewTypes.find((t) => t.id === input.typeId);
          if (!type) throw new HiringInputError("invalid_input", "Check the highlighted fields.", { typeId: "Choose an interview type from the list." });
          typeName = type.name;
        }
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
              const busy = await freeBusy(input.startsAt, endsAt);
              if (overlapsBusy(input.startsAt, endsAt, busy)) throw new HiringInputError("busy", INTERVIEW_BUSY);
            }
            const created = await insertEvent({
              id: googleEventId,
              summary: interviewSummary(facts),
              description: eventDescription(facts, base),
              location: input.placeKind === "meet" ? null : input.place,
              start: input.startsAt,
              end: endsAt,
              attendees: [context.email, ...interviewers.filter((s) => s.id !== ownerId).map((s) => s.email)],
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
          const email = candidateInterviewEmail({
            ...withLink,
            firstName: firstWord(context.personName),
            interviewerNames,
            schedulerFirstName: firstWord(scheduler?.name ?? a.name),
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
              ? interviewers.map((s) => {
                  const mail = staffInterviewEmail({
                    ...withLink,
                    schedulerName: scheduler?.name ?? a.name,
                    profileUrl: base ? `${base}/roles/${context.roleId}/applications/${applicationId}` : null,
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

/** E14-REQ-16: each staff interviewer's own `.ics`, through `sendEmail` directly (not rows in Messages). A failure is logged by interview id only. */
async function sendStaffInvites(actor: UserActor, interviewId: string, sends: StaffSend[]): Promise<void> {
  let sent = 0;
  let failed = 0;
  for (const s of sends) {
    try {
      const mail = messageEmail(s.email, s.subject, s.body, actor.email);
      await sendEmail({ ...mail, attachments: [{ filename: ICS_FILENAME, content: s.invite, contentType: icsContentType("REQUEST") }] });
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
  items: InterviewItem[];
  /** No calendar connection row at all: a Google-made interview then says its changes won't reach Google. */
  calendarDisconnected: boolean;
};

/** E14-REQ-18: the application's interviews. Needs `candidate.view`; event `interview.listed` with the count. */
export async function listInterviews(actor: Actor | null, applicationId: string, now: Date = new Date()): Promise<InterviewsView> {
  const view = await withAccess<InterviewsView>(
    actor,
    { permission: "candidate.view", action: "interview.listed", record: { type: "application", id: applicationId }, details: (v) => ({ count: v.items.length }) },
    async (tx) => {
      const items = await listInterviewsTx(tx, applicationId, now);
      if (items.length === 0) return { items, calendarDisconnected: false };
      const [row] = await tx.select({ id: calendarConnection.id }).from(calendarConnection).limit(1);
      return { items, calendarDisconnected: !row };
    },
  );
  return view;
}

// ---------------------------------------------------------------------------
// Purge and delete candidate (E14-REQ-19)

/**
 * After a purge or a delete-candidate commits: deletes each future Google event
 * with `sendUpdates=all`, when a calendar is connected. A failure is logged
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
      await deleteEvent(id, "all");
    } catch (error) {
      const kind = googleErrorKind(error);
      console.error("interview.google_delete_failed", { kind });
    }
  }
}
