import { eq } from "drizzle-orm";
import { errorFields } from "@/src/core/log";
import { appBaseUrl, placeLine, requestedTimeEmail } from "@/src/comms/interview-emails";
import { confirmExpiry, signConfirmToken } from "@/src/hiring/confirm-token";
import { runAfterResponse } from "@/src/http/after-response";
import { interviewContextTx, lockInterviewersTx, staffByIdsTx } from "@/src/hiring/interviews";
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
import { user } from "@/src/core/schema";
import { interview, role } from "@/src/hiring/schema";
import { slotWindow, type BusyInterval } from "@/src/hiring/slots";
import { getDb, type Tx } from "@/src/platform/db";
import { sendEmail } from "@/src/platform/email";
import { googleErrorKind, GoogleCalendarError } from "@/src/platform/google-calendar";
import { isRecordAllowed } from "./role-limit";
import { teamBusy } from "./team-availability";
import { recordCappedRefusal, withApplicantAccess } from "./applicant";
import { calendarStateTx, type CalendarState } from "./interviews";

/**
 * Epic 14, story 14.5 (E14-REQ-42..44): the candidate's side of "pick a time". Every call takes the
 * application from the personal link's cookie, never from the request (INV-8): another application's
 * interview id is "not found". Audit (INV-9, applicant actor): `interview.offer_viewed`,
 * `interview.time_picked`, `interview.none_work` and, on a refusal, `interview.pick_refused` with the
 * rule `taken`, `passed`, `not_offered` or `need_backup`: ids, enums and counts only, never a time, a note or an address.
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
  /** The time the candidate asked for, waiting for the church to confirm (nothing is booked yet). */
  requested: { startsAt: string; backupStartsAt: string | null; passed: boolean } | null;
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

// ---------------------------------------------------------------------------
// The pick (E14-REQ-43)

export type PickRule = "taken" | "passed" | "not_offered" | "need_backup";

export const PICK_NEEDS_BACKUP = "Pick a backup time too: a second time that would also work.";

type Requested = { interviewId: string; offerMode: "open" | "slots"; changed: boolean; email: StaffRequestEmail | null };
type StaffRequestEmail = { to: string; recipientId: string; candidateName: string; roleTitle: string; roleId: string; typeName: string | null; title: string; lengthMinutes: number; startsAt: Date; backupStartsAt: Date | null; requestedAt: Date };

export type PickAnswer =
  | { status: 200; body: { ok: true; startsAt: string } }
  | { status: 403; body: { ok: false; error: { code: "forbidden"; message: string } } }
  | { status: 404; body: { ok: false; error: { code: "not_found"; message: string } } }
  | { status: 409; body: { ok: false; error: { code: PickRule; message: string } } };

/** The first active user of these groups who may see the application; the role's hiring lead comes last. */
async function firstWhoMaySeeTx(tx: Tx, applicationId: string, roleId: string, groups: string[][]) {
  const [limit] = await tx.select({ leadId: role.hiringLeadId }).from(role).where(eq(role.id, roleId));
  for (const ids of [...groups, limit?.leadId ? [limit.leadId] : []]) {
    for (const staff of await staffByIdsTx(tx, ids, { activeOnly: true })) {
      const [row] = await tx.select({ appRole: user.appRole }).from(user).where(eq(user.id, staff.id));
      const viewer = { userId: staff.id, appRole: row.appRole };
      if (await isRecordAllowed(tx, viewer, { permission: "candidate.view", action: "application.viewed", record: { type: "application", id: applicationId } })) return staff;
    }
  }
  return null;
}

const notFound = (): PickAnswer => ({ status: 404, body: { ok: false, error: { code: "not_found", message: "Not found" } } });

/**
 * E14-REQ-43 (the hiring manager's decision: the candidate REQUESTS a time and a person confirms it): the
 * candidate asks for `startsAt` (and, E15-REQ-10, `backupStartsAt`) of one Offered (or already Requested) interview. One transaction: the interview
 * row is locked (`for update`), then the interviewers' advisory locks are taken in user-id order, so two requests
 * that share a staff member, or one candidate twice, cannot both hold the same time. The request is refused
 * (nothing saved, `interview.pick_refused` recorded with the rule) when the interview is no longer open
 * (`not_offered`), the time has passed (`passed`), is not one of the offered times (`taken`), or is busy now
 * (`taken`): Google's free/busy and the interviewers' other interviews, and other candidates' requested times,
 * are re-read. Otherwise the interview becomes `requested` and HOLDS that time. NOTHING is booked: no Google
 * event, no invite, no email to the candidate. The staff member who offered the times is emailed
 * "<Name> requested <time>" with a one-click Confirm; Needs you lists "Confirm interview time". The candidate
 * may change the request until staff confirm.
 */
export async function pickTime(token: string, interviewId: string, startsAt: Date, context: Context, backupStartsAt: Date | null = null): Promise<PickAnswer> {
  const now = context.now ?? new Date();
  const state: { notFound: boolean; rule: PickRule | null } = { notFound: false, rule: null };
  const result = await withApplicantAccess<Requested | null>(
    token,
    {
      action: "interview.time_requested",
      details: (r) => ({ interviewId: r.interviewId, offerMode: r.offerMode, changed: r.changed }),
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
      if (row.status !== "offered" && row.status !== "requested") return refuse("not_offered");
      const times = backupStartsAt ? [startsAt, backupStartsAt] : [startsAt];
      if (times.some((t) => t.getTime() <= now.getTime())) return refuse("passed");
      if (backupStartsAt && backupStartsAt.getTime() === startsAt.getTime()) return refuse("need_backup");
      const [offer] = await offeredInterviewsTx(tx, actor.applicationId, interviewId);
      if (!offer) return refuse("not_offered");
      const settings = await readSchedulingSettingsTx(tx);
      const calendar = await calendarStateTx(tx);
      if (offer.offerMode === "open" && !calendar.connected) return refuse("taken");
      // Only the offered or open starts can be requested: the working hours, the step, the notice and the window.
      const offered = pickableDays(offer, settings, now, []);
      if (times.some((t) => !isPickable(offered, t))) return refuse("taken");

      const ownerId = calendar.connected && calendar.ownerId ? calendar.ownerId : offer.scheduledBy;
      const interviewerIds = [...new Set([...offer.interviewerIds, ownerId])];
      await lockInterviewersTx(tx, interviewerIds);

      // Everything that is busy over the whole offer, read after the locks: the interviewers' other interviews,
      // other candidates' held times, and the calendars.
      const span = offerSpan(offer, now);
      let busy = await scheduledBusyTx(tx, interviewerIds, span.from, span.to, offer.id);
      if (calendar.connected) {
        try {
          const team = await teamBusy(tx, interviewerIds, span.from, span.to);
          busy = [...busy, ...team.owner, ...team.others];
          if (team.unreadable.length > 0 && offer.offerMode === "open") return refuse("taken");
        } catch (error) {
          if (!(error instanceof GoogleCalendarError)) throw error;
          // Open times were never vetted by the hiring manager: without the calendar they can't be requested.
          // A hand-picked time was; the hiring manager checks the calendar before confirming.
          if (offer.offerMode === "open") return refuse("taken");
        }
      }
      const open = pickableDays(offer, settings, now, busy);
      if (times.some((t) => !isPickable(open, t))) return refuse("taken");
      // E15-REQ-10: with a second open time to choose from, a backup is required.
      if (!backupStartsAt && open.reduce((n, d) => n + d.starts.length, 0) >= 2) return refuse("need_backup");
      const context2 = await interviewContextTx(tx, actor.applicationId);
      if (!context2 || context2.outcome) return refuse("not_offered");

      const at = new Date();
      await tx.update(interview).set({ status: "requested", requestedStartsAt: startsAt, backupStartsAt, requestedAt: at, noneWorkAt: null, noneWorkNote: null, updatedAt: at }).where(eq(interview.id, interviewId));
      // Who is told: the staff member who sent the offer, else the calendar's connected user, else an interviewer.
      // Epic 16 story 2: the email names the candidate, so only someone who may see them gets it.
      const fallbackIds = [calendar.ownerId, ...offer.interviewerIds].filter((id): id is string => Boolean(id));
      const other = await firstWhoMaySeeTx(tx, actor.applicationId, context2.roleId, [[offer.scheduledBy], fallbackIds]);
      return {
        interviewId,
        offerMode: offer.offerMode,
        changed: row.status === "requested",
        email: other
          ? { to: other.email, recipientId: other.id, candidateName: context2.personName, roleTitle: context2.roleTitle, roleId: context2.roleId, typeName: row.typeName, title: offer.title, lengthMinutes: offer.lengthMinutes, startsAt, backupStartsAt, requestedAt: at }
          : null,
      };
    },
    { ...context, now },
  );

  if (!result.ok) return { status: 403, body: { ok: false, error: { code: "forbidden", message: "This link no longer works." } } };
  if (!result.value) {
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
    return { status: 409, body: { ok: false, error: { code: rule, message: rule === "not_offered" ? PICK_NOT_OFFERED : rule === "need_backup" ? PICK_NEEDS_BACKUP : PICK_TAKEN } } };
  }
  const requested = result.value;
  if (requested.email) {
    const email = requested.email;
    runAfterResponse(() => sendRequestEmail(interviewId, result.actor.applicationId, email));
  }
  return { status: 200, body: { ok: true, startsAt: startsAt.toISOString() } };
}

/** Emails the staff member "<Name> requested <time>" with the one-click Confirm. Sent directly (not a row in Messages): staff mail. */
async function sendRequestEmail(interviewId: string, applicationId: string, e: StaffRequestEmail): Promise<void> {
  try {
    const base = appBaseUrl();
    const secret = await signConfirmToken({ i: interviewId, t: e.startsAt.getTime(), r: e.requestedAt.getTime(), u: e.recipientId, e: confirmExpiry(e.requestedAt, e.startsAt) });
    const mail = requestedTimeEmail({
      candidateName: e.candidateName,
      roleTitle: e.roleTitle,
      typeName: e.typeName,
      title: e.title,
      lengthMinutes: e.lengthMinutes,
      startsAt: e.startsAt,
      backupStartsAt: e.backupStartsAt,
      confirmUrl: base && secret ? `${base}/interviews/confirm/${secret}` : null,
      profileUrl: base ? `${base}/roles/${e.roleId}/applications/${applicationId}` : null,
    });
    await sendEmail({ to: e.to, subject: mail.subject, text: mail.text, html: mail.html });
  } catch (error) {
    console.error("interview.request_email_failed", { interviewId, ...errorFields(error) });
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
