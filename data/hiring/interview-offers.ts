import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "@/data/platform/db";
import { OFFER_SLOTS_MAX, OFFER_SLOTS_MIN, OFFER_WINDOW_CHOICES, OFFER_WINDOW_DEFAULT } from "./offer-model";
import { parseInterviewInput, type InterviewFieldErrors, type InterviewInput, type PlaceKind } from "./interview-input";
import type { SchedulingSettings } from "./scheduling-settings";
import * as schema from "./schema";
import { churchDayLabel, churchWallClock, suggestSlots, touchesBusy, type BusyInterval, type SlotDay } from "./slots";

/**
 * Epic 14, story 14.5 (E14-REQ-40..46): the candidate picks a time. Input checks,
 * the free-time computation and the reads and writes inside one transaction. The
 * Google and email calls are orchestrated in `data/access/interview-offers.ts`
 * (hiring manager) and `data/access/interview-pick.ts` (candidate). Times are UTC
 * in the database and church time on screen (D14-9).
 *
 * Two ways to offer: `open` ("Any of my open times": every free start inside the
 * scheduling settings, read live from the calendar) and `slots` ("Only these
 * times": 2 to 6 hand-picked starts). Nothing is held on a calendar (D14-6).
 */

export { OFFER_SLOTS_MAX, OFFER_SLOTS_MIN, OFFER_WINDOW_CHOICES, OFFER_WINDOW_DEFAULT };
export const NONE_WORK_NOTE_MAX = 500;
/** E14-REQ-45: an offer nobody picked within this many business days needs the hiring manager. */
export const PICK_BUSINESS_DAYS = 2;

export type OfferMode = "open" | "slots";

export type OfferInput = Omit<InterviewInput, "startsAt" | "mode" | "force"> & {
  offerMode: OfferMode;
  /** `open` only. */
  windowDays: number;
  /** `slots` only: 2 to 6 distinct future starts (UTC instants, whole minutes). */
  slots: Date[];
  /** Offering new times for this Offered interview (E14-REQ-45), or null for a new offer. */
  interviewId: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * E14-REQ-40: validates the offer form. The shared fields (title, length, where, interviewers, note) are checked
 * as a booking's are; then the mode, the window and the slots. `now` and the settings' minimum notice are passed
 * in so a time inside the notice is refused with a message under the time list.
 */
export function parseOfferInput(raw: unknown, now: Date, settings: Pick<SchedulingSettings, "minNoticeHours">): { ok: true; value: OfferInput } | { ok: false; errors: InterviewFieldErrors } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // The shared fields: a placeholder start stands in for the one the candidate will pick.
  const shared = parseInterviewInput({ ...input, startsAt: new Date(now.getTime() + 365 * 86_400_000).toISOString(), mode: "google", force: false }, now);
  const errors: InterviewFieldErrors = shared.ok ? {} : { ...shared.errors };
  delete errors.startsAt;

  const offerMode: OfferMode | null = input.offerMode === "open" ? "open" : input.offerMode === "slots" ? "slots" : null;
  if (!offerMode) errors.offerMode = "Choose how to offer times.";

  const windowRaw = typeof input.windowDays === "number" ? input.windowDays : typeof input.windowDays === "string" ? Number(input.windowDays) : OFFER_WINDOW_DEFAULT;
  const windowDays = (OFFER_WINDOW_CHOICES as readonly number[]).includes(windowRaw) ? windowRaw : Number.NaN;
  if (offerMode === "open" && Number.isNaN(windowDays)) errors.windowDays = "Choose 7, 14 or 21 days.";

  const slots: Date[] = [];
  if (offerMode === "slots") {
    const given = Array.isArray(input.slots) ? input.slots : [];
    const earliest = now.getTime() + settings.minNoticeHours * 3_600_000;
    let bad = false;
    for (const value of given) {
      const at = typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value) ? new Date(value) : new Date(Number.NaN);
      if (Number.isNaN(at.getTime())) {
        bad = true;
        continue;
      }
      const whole = new Date(Math.floor(at.getTime() / 60_000) * 60_000);
      if (!slots.some((s) => s.getTime() === whole.getTime())) slots.push(whole);
    }
    if (bad) errors.slots = "Choose valid times.";
    else if (slots.length < OFFER_SLOTS_MIN || slots.length > OFFER_SLOTS_MAX) errors.slots = `Offer ${OFFER_SLOTS_MIN} to ${OFFER_SLOTS_MAX} different times.`;
    else if (slots.some((s) => s.getTime() < earliest)) {
      errors.slots = settings.minNoticeHours > 0 ? `Every time must be at least ${settings.minNoticeHours} hours from now.` : "Every time must be in the future.";
    }
  }

  const interviewId = typeof input.interviewId === "string" && UUID.test(input.interviewId) ? input.interviewId.toLowerCase() : null;
  if (Object.keys(errors).length > 0 || !shared.ok || !offerMode) return { ok: false, errors };
  const { startsAt: _startsAt, mode: _mode, force: _force, ...rest } = shared.value;
  void _startsAt;
  void _mode;
  void _force;
  slots.sort((a, b) => a.getTime() - b.getTime());
  return { ok: true, value: { ...rest, offerMode, windowDays: Number.isNaN(windowDays) ? OFFER_WINDOW_DEFAULT : windowDays, slots, interviewId } };
}

/** E14-REQ-44: the "None of these work" note, trimmed; null when empty. Null with an error message when too long. */
export function parseNoneWorkNote(raw: unknown): { ok: true; note: string | null } | { ok: false; message: string } {
  const text = typeof raw === "string" ? raw.trim() : "";
  if ([...text].length > NONE_WORK_NOTE_MAX) return { ok: false, message: `Use ${NONE_WORK_NOTE_MAX} characters or fewer.` };
  return { ok: true, note: text || null };
}

/**
 * A busy block for every other Scheduled interview of any of these staff, overlapping [from, to) (E14-REQ-42, 43),
 * and for both times of a pending request (E15-REQ-11: first choice and backup are held). `heldOnly` leaves out
 * the Scheduled ones, which are already on the calendar.
 */
export async function scheduledBusyTx(tx: Tx, userIds: readonly string[], from: Date, to: Date, exceptInterviewId: string | null = null, heldOnly = false): Promise<BusyInterval[]> {
  if (userIds.length === 0) return [];
  const rows = await tx
    .selectDistinct({
      id: schema.interview.id,
      status: schema.interview.status,
      startsAt: schema.interview.startsAt,
      requestedStartsAt: schema.interview.requestedStartsAt,
      backupStartsAt: schema.interview.backupStartsAt,
      lengthMinutes: schema.interview.lengthMinutes,
    })
    .from(schema.interview)
    .innerJoin(schema.interviewInterviewer, eq(schema.interviewInterviewer.interviewId, schema.interview.id))
    .where(
      and(
        inArray(schema.interview.status, heldOnly ? ["requested"] : ["scheduled", "requested"]),
        inArray(schema.interviewInterviewer.userId, [...userIds]),
        exceptInterviewId ? ne(schema.interview.id, exceptInterviewId) : undefined,
      ),
    );
  return rows.flatMap((r) => {
    const starts = r.status === "requested" ? [r.requestedStartsAt, r.backupStartsAt] : [r.startsAt];
    return starts.flatMap((start) => {
      if (!start) return [];
      const end = new Date(start.getTime() + r.lengthMinutes * 60_000);
      return start < to && end > from ? [{ start, end }] : [];
    });
  });
}

export type OfferedInterview = {
  id: string;
  applicationId: string;
  title: string;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  note: string | null;
  offerMode: OfferMode;
  windowDays: number;
  offeredAt: Date;
  noneWorkAt: Date | null;
  noneWorkNote: string | null;
  /** `requested`: the time the candidate asked for, waiting for staff to confirm. */
  status: "offered" | "requested";
  requestedStartsAt: Date | null;
  requestedAt: Date | null;
  backupStartsAt: Date | null;
  scheduledBy: string;
  interviewerIds: string[];
  /** `slots` only, soonest first. */
  slots: Date[];
  /** E15-REQ-22: times an interviewer said don't work; never offered again. */
  declinedStarts: Date[];
};

/** The application's Offered interviews, oldest offer first, with their interviewers' ids and hand-picked slots. */
export async function offeredInterviewsTx(tx: Tx, applicationId: string, only: string | null = null): Promise<OfferedInterview[]> {
  const rows = await tx
    .select()
    .from(schema.interview)
    .where(and(eq(schema.interview.applicationId, applicationId), inArray(schema.interview.status, ["offered", "requested"]), only ? eq(schema.interview.id, only) : undefined))
    .orderBy(asc(schema.interview.offeredAt), asc(schema.interview.id));
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const people = await tx.select({ interviewId: schema.interviewInterviewer.interviewId, userId: schema.interviewInterviewer.userId }).from(schema.interviewInterviewer).where(inArray(schema.interviewInterviewer.interviewId, ids));
  const slots = await tx.select({ interviewId: schema.interviewSlot.interviewId, startsAt: schema.interviewSlot.startsAt }).from(schema.interviewSlot).where(inArray(schema.interviewSlot.interviewId, ids)).orderBy(asc(schema.interviewSlot.startsAt));
  return rows.map((r) => ({
    id: r.id,
    applicationId: r.applicationId,
    title: r.title,
    lengthMinutes: r.lengthMinutes,
    placeKind: r.placeKind,
    place: r.place,
    note: r.note,
    offerMode: r.offerMode ?? "slots",
    windowDays: r.windowDays ?? OFFER_WINDOW_DEFAULT,
    offeredAt: r.offeredAt ?? r.createdAt,
    noneWorkAt: r.noneWorkAt,
    noneWorkNote: r.noneWorkNote,
    status: r.status === "requested" ? "requested" : "offered",
    requestedStartsAt: r.requestedStartsAt,
    requestedAt: r.requestedAt,
    backupStartsAt: r.backupStartsAt,
    scheduledBy: r.scheduledBy,
    interviewerIds: people.filter((p) => p.interviewId === r.id).map((p) => p.userId).sort(),
    slots: slots.filter((s) => s.interviewId === r.id).map((s) => s.startsAt),
    declinedStarts: r.declinedStarts ?? [],
  }));
}

/** Locks one interview of one application for the rest of the transaction. Null when it isn't that application's (a 404, INV-8). */
export async function lockInterviewTx(tx: Tx, applicationId: string, interviewId: string): Promise<typeof schema.interview.$inferSelect | null> {
  if (!UUID.test(interviewId)) return null;
  const [row] = await tx
    .select()
    .from(schema.interview)
    .where(and(eq(schema.interview.id, interviewId), eq(schema.interview.applicationId, applicationId)))
    .for("update");
  return row ?? null;
}

/** The interviewers of an interview, ids sorted. */
export async function interviewerIdsTx(tx: Tx, interviewId: string): Promise<string[]> {
  const rows = await tx.select({ userId: schema.interviewInterviewer.userId }).from(schema.interviewInterviewer).where(eq(schema.interviewInterviewer.interviewId, interviewId));
  return rows.map((r) => r.userId).sort();
}

/** Replaces an interview's hand-picked slots. */
export async function replaceSlotsTx(tx: Tx, interviewId: string, starts: readonly Date[], newId: () => string, at: Date): Promise<void> {
  await tx.delete(schema.interviewSlot).where(eq(schema.interviewSlot.interviewId, interviewId));
  if (starts.length > 0) await tx.insert(schema.interviewSlot).values(starts.map((startsAt) => ({ id: newId(), interviewId, startsAt, createdAt: at })));
}

export type OfferSettings = Pick<SchedulingSettings, "workingHours" | "bufferMinutes" | "minNoticeHours" | "lookaheadDays" | "slotStepMinutes">;

/**
 * E14-REQ-42: the starts a candidate may pick, by church day. `open`: every free start inside the working hours
 * for the offer's window (`suggestSlots` with the window as the lookahead). `slots`: the hand-picked starts still
 * in the future that no busy block (with the buffer) touches. `busy` is Google's blocks plus the interviewers'
 * other Scheduled interviews; when Google couldn't be read it holds only the second kind and the pick re-checks.
 */
export function pickableDays(offer: Pick<OfferedInterview, "offerMode" | "windowDays" | "lengthMinutes" | "slots"> & { declinedStarts?: Date[] }, settings: OfferSettings, now: Date, busy: readonly BusyInterval[]): SlotDay[] {
  const declined = new Set((offer.declinedStarts ?? []).map((d) => d.getTime()));
  if (offer.offerMode === "open") {
    const days = suggestSlots({ now, busy, settings: { ...settings, lookaheadDays: offer.windowDays }, lengthMinutes: offer.lengthMinutes });
    if (declined.size === 0) return days;
    return days.map((d) => ({ ...d, starts: d.starts.filter((s) => !declined.has(s.getTime())) })).filter((d) => d.starts.length > 0);
  }
  const days = new Map<string, Date[]>();
  for (const start of offer.slots) {
    if (start.getTime() < now.getTime() + settings.minNoticeHours * 3_600_000 || declined.has(start.getTime())) continue;
    const end = new Date(start.getTime() + offer.lengthMinutes * 60_000);
    if (touchesBusy(start, end, busy, settings.bufferMinutes)) continue;
    const date = churchWallClock(start).date;
    days.set(date, [...(days.get(date) ?? []), start]);
  }
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, starts]) => ({ date, label: churchDayLabel(date), starts: starts.sort((a, b) => a.getTime() - b.getTime()) }));
}

/** True when `start` is one of the starts `pickableDays` returns. */
export function isPickable(days: readonly SlotDay[], start: Date): boolean {
  return days.some((d) => d.starts.some((s) => s.getTime() === start.getTime()));
}

/** True when every hand-picked slot of an `offered` interview is in the past (E14-REQ-45 "All offered times have passed"). */
export function allSlotsPassed(slots: readonly Date[], now: Date): boolean {
  return slots.length > 0 && slots.every((s) => s.getTime() <= now.getTime());
}

/** The applications' oldest unanswered offer time and whether any offered interview was answered "none work" (Needs you). */
export async function offerFactsTx(tx: Tx, applicationIds: readonly string[]): Promise<Map<string, { unpickedSince: Date | null; noneWork: boolean; requested: boolean }>> {
  const result = new Map<string, { unpickedSince: Date | null; noneWork: boolean; requested: boolean }>();
  if (applicationIds.length === 0) return result;
  const rows = await tx
    .select({ applicationId: schema.interview.applicationId, status: schema.interview.status, offeredAt: schema.interview.offeredAt, noneWorkAt: schema.interview.noneWorkAt })
    .from(schema.interview)
    .where(and(inArray(schema.interview.applicationId, [...applicationIds]), inArray(schema.interview.status, ["offered", "requested"])));
  for (const r of rows) {
    const current = result.get(r.applicationId) ?? { unpickedSince: null, noneWork: false, requested: false };
    if (r.status === "requested") current.requested = true;
    else if (r.noneWorkAt) current.noneWork = true;
    else if (r.offeredAt && (!current.unpickedSince || r.offeredAt.getTime() < current.unpickedSince.getTime())) current.unpickedSince = r.offeredAt;
    result.set(r.applicationId, current);
  }
  return result;
}
