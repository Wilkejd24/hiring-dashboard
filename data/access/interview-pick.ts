import { sendAsks, whoMaySeeTx, type Ask } from "./interview-asks";
import { requiredInterviewersTx } from "@/data/hiring/interview-answers";
import { eq } from "drizzle-orm";
import { runAfterResponse } from "@/data/http/after-response";
import { interviewContextTx } from "@/data/hiring/interviews";
import { lockInterviewersTx, staffByIdsTx, type StaffChoice } from "@/data/hiring/interview-staff";
import {
  isPickable,
  lockInterviewTx,
  offeredInterviewsTx,
  pickableDays,
  scheduledBusyTx,
} from "@/data/hiring/interview-offers";
import { takePickChangeTx } from "@/data/hiring/intake-rate-limits";
import { readSchedulingSettingsTx } from "@/data/hiring/scheduling-settings";
import { interview, role } from "@/data/hiring/schema";
import { type Tx } from "@/data/platform/db";
import { GoogleCalendarError } from "@/data/platform/google-calendar/errors";
import { teamBusy } from "./team-availability";
import { recordCappedRefusal, withApplicantAccess } from "./applicant";
import { calendarStateTx } from "./interviews";
import { offerSpan, type Context } from "./interview-pick-times";

/**
 * Epic 14, story 14.5 (E14-REQ-42..44): the candidate's side of "pick a time". Every call takes the
 * application from the personal link's cookie, never from the request (INV-8): another application's
 * interview id is "not found". Audit (INV-9, applicant actor): `interview.offer_viewed`,
 * `interview.time_picked`, `interview.none_work` and, on a refusal, `interview.pick_refused` with the
 * rule `taken`, `passed`, `not_offered`, `need_backup` or `too_many`: ids, enums and counts only, never a time, a note or an address.
 */

export const PICK_TAKEN = "That time was just taken. Pick another.";
export const PICK_NOT_OFFERED = "These times are no longer open. We'll send new ones if you need them.";

// ---------------------------------------------------------------------------
// The pick (E14-REQ-43)

export type PickRule = "taken" | "passed" | "not_offered" | "need_backup" | "too_many";

export const PICK_TOO_MANY = "You've changed your times a lot today, so please try again tomorrow.";
export const PICK_NEEDS_BACKUP = "Pick a backup time too: a second time that would also work.";

type Requested = { interviewId: string; offerMode: "open" | "slots"; changed: boolean; ask: Ask | null };

export type PickAnswer =
  | { status: 200; body: { ok: true; startsAt: string } }
  | { status: 403; body: { ok: false; error: { code: "forbidden"; message: string } } }
  | { status: 404; body: { ok: false; error: { code: "not_found"; message: string } } }
  | { status: 409; body: { ok: false; error: { code: PickRule; message: string } } };

/** The first active user of these groups who may see the application; the role's hiring lead comes last. */
async function firstWhoMaySeeTx(tx: Tx, applicationId: string, roleId: string, groups: string[][]) {
  const [limit] = await tx.select({ leadId: role.hiringLeadId }).from(role).where(eq(role.id, roleId));
  for (const ids of [...groups, limit?.leadId ? [limit.leadId] : []]) {
    const [staff] = await whoMaySeeTx(tx, applicationId, await staffByIdsTx(tx, ids, { activeOnly: true }));
    if (staff) return staff;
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
 * may change the request until staff confirm, a limited number of times a day (`too_many`); asking again for the same
 * times succeeds and does nothing.
 */
export async function pickTime(token: string, interviewId: string, startsAt: Date, context: Context, backupStartsAt: Date | null = null): Promise<PickAnswer> {
  const now = context.now ?? new Date();
  const state: { notFound: boolean; repeat: boolean; rule: PickRule | null } = { notFound: false, repeat: false, rule: null };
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
      // Before any check that could refuse a time: what is already asked for stands, and nobody is emailed again.
      if (row.status === "requested" && row.requestedStartsAt?.getTime() === startsAt.getTime() && row.backupStartsAt?.getTime() === backupStartsAt?.getTime()) {
        state.repeat = true;
        return null;
      }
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

      if (row.status === "requested" && !(await takePickChangeTx(tx, interviewId, now))) return refuse("too_many");

      const at = new Date();
      await tx.update(interview).set({ status: "requested", requestedStartsAt: startsAt, backupStartsAt, requestedAt: at, firstDeclinedAt: null, noneWorkAt: null, noneWorkNote: null, updatedAt: at }).where(eq(interview.id, interviewId));
      // E15-REQ-21: with two or more interviewers each is asked; with one, as before, the staff member who sent
      // the offer is told (else the calendar's connected user, else an interviewer).
      // Epic 16 story 2: the email names the candidate, so only someone who may see them gets it.
      const required = await requiredInterviewersTx(tx, offer, ownerId);
      const group = required.length >= 2;
      let recipients: StaffChoice[];
      let inform: StaffChoice | null = null;
      if (group) {
        recipients = await whoMaySeeTx(tx, actor.applicationId, required);
        const offerer = (await staffByIdsTx(tx, [offer.scheduledBy], { activeOnly: true })).filter((o) => !required.some((r) => r.id === o.id));
        [inform = null] = await whoMaySeeTx(tx, actor.applicationId, offerer);
      } else {
        const fallbackIds = [calendar.ownerId, ...offer.interviewerIds].filter((id): id is string => Boolean(id));
        const other = await firstWhoMaySeeTx(tx, actor.applicationId, context2.roleId, [[offer.scheduledBy], fallbackIds]);
        recipients = other ? [other] : [];
      }
      return {
        interviewId,
        offerMode: offer.offerMode,
        changed: row.status === "requested",
        ask: recipients.length
          ? { interviewId, applicationId: actor.applicationId, roleId: context2.roleId, candidateName: context2.personName, roleTitle: context2.roleTitle, typeName: row.typeName, title: offer.title, lengthMinutes: offer.lengthMinutes, startsAt, backupStartsAt, requestedAt: at, recipients, group, backupRound: false, inform }
          : null,
      };
    },
    { ...context, now },
  );

  if (!result.ok) return { status: 403, body: { ok: false, error: { code: "forbidden", message: "This link no longer works." } } };
  if (!result.value) {
    if (state.notFound) return notFound();
    if (state.repeat) return { status: 200, body: { ok: true, startsAt: startsAt.toISOString() } };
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
    return { status: 409, body: { ok: false, error: { code: rule, message: { taken: PICK_TAKEN, passed: PICK_TAKEN, not_offered: PICK_NOT_OFFERED, need_backup: PICK_NEEDS_BACKUP, too_many: PICK_TOO_MANY }[rule] } } };
  }
  const requested = result.value;
  if (requested.ask) {
    const ask = requested.ask;
    runAfterResponse(() => sendAsks(ask));
  }
  return { status: 200, body: { ok: true, startsAt: startsAt.toISOString() } };
}
