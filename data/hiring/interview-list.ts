// Lists an application's interviews as the profile shows them.

import { asc, eq, inArray, sql } from "drizzle-orm";
import { user } from "@/data/core/schema";
import type { Tx } from "@/data/platform/db";
import { applicationIdSchema } from "./candidates";
import * as schema from "./schema";
import type { InterviewStatus, PlaceKind, InterviewVia } from "./interview-input";
import { staffByIdsTx } from "./interview-staff";

export type InterviewItem = {
  id: string;
  title: string;
  typeName: string | null;
  status: InterviewStatus;
  /** Scheduled with its end in the past (E14-REQ-18). */
  held: boolean;
  /** The start has passed (it may still be going). */
  started: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  lengthMinutes: number;
  placeKind: PlaceKind;
  place: string | null;
  meetUrl: string | null;
  via: InterviewVia | null;
  interviewers: string[];
  /** Epic 16 story 6: staff-only notes for the interviewers. */
  interviewerNote: string | null;
  /** Story 14.3: what Change needs to fill in the dialog, and what the card says about a cancel or a change made in Google. */
  note: string | null;
  interviewerIds: string[];
  /** The interviewer who cannot be removed: the calendar owner (Google) or the scheduler (`.ics`). */
  lockedInterviewerId: string;
  googleChange: "moved" | "cancelled" | null;
  cancelledByName: string | null;
  /** Story 14.5: an Offered interview's mode, window, hand-picked times and the candidate's "none work" answer. */
  offer: OfferItem | null;
  /** Story 14.5: booked by email invite because Google didn't respond at the pick; not yet dismissed. */
  fallbackAt: Date | null;
};

export type OfferItem = {
  mode: "open" | "slots";
  windowDays: number | null;
  offeredAt: Date;
  slots: { at: Date; passed: boolean }[];
  /** Every hand-picked time has passed (E14-REQ-45 "All offered times have passed"). */
  allPassed: boolean;
  noneWorkAt: Date | null;
  noneWorkNote: string | null;
  /** `requested`: the candidate asked for this time; nothing is booked until staff confirm. */
  requested: {
    startsAt: Date;
    at: Date;
    passed: boolean;
    backup: { startsAt: Date; passed: boolean } | null;
    /** Story 15.3: the first choice didn't work, so this is the backup. */
    backupRound: boolean;
    /** Story 15.3: with two or more interviewers, who has and hasn't answered; null with one. */
    group: { userId: string; name: string; answer: "confirmed" | "declined" | null; isMe: boolean; replaceable: boolean }[] | null;
  } | null;
};

/** E14-REQ-18: the application's interviews, soonest first, with the interviewers' names. */
export async function listInterviewsTx(tx: Tx, applicationId: string, now: Date): Promise<InterviewItem[]> {
  if (!applicationIdSchema.safeParse(applicationId).success) return [];
  const rows = await tx
    .select()
    .from(schema.interview)
    .where(eq(schema.interview.applicationId, applicationId))
    .orderBy(asc(schema.interview.startsAt), asc(schema.interview.id));
  if (rows.length === 0) return [];
  const people = await tx
    .select({ interviewId: schema.interviewInterviewer.interviewId, userId: schema.interviewInterviewer.userId, name: user.name })
    .from(schema.interviewInterviewer)
    .innerJoin(user, eq(user.id, schema.interviewInterviewer.userId))
    .where(inArray(schema.interviewInterviewer.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(sql`lower(${user.name})`), asc(user.id));
  const cancellerIds = [...new Set(rows.flatMap((r) => (r.cancelledBy ? [r.cancelledBy] : [])))];
  const cancellers = new Map((await staffByIdsTx(tx, cancellerIds)).map((s) => [s.id, s.name]));
  const slotRows = await tx
    .select({ interviewId: schema.interviewSlot.interviewId, startsAt: schema.interviewSlot.startsAt })
    .from(schema.interviewSlot)
    .where(inArray(schema.interviewSlot.interviewId, rows.map((r) => r.id)))
    .orderBy(asc(schema.interviewSlot.startsAt));
  return rows.map((r) => {
    const slots = slotRows.filter((s) => s.interviewId === r.id).map((s) => s.startsAt);
    const endsAt = r.startsAt ? new Date(r.startsAt.getTime() + r.lengthMinutes * 60_000) : null;
    return {
      id: r.id,
      title: r.title,
      typeName: r.typeName,
      status: r.status,
      held: r.status === "scheduled" && endsAt !== null && endsAt.getTime() <= now.getTime(),
      started: r.startsAt !== null && r.startsAt.getTime() <= now.getTime(),
      startsAt: r.startsAt,
      endsAt,
      lengthMinutes: r.lengthMinutes,
      placeKind: r.placeKind,
      place: r.place,
      meetUrl: r.meetUrl,
      via: r.via,
      interviewers: people.filter((p) => p.interviewId === r.id).map((p) => p.name),
      offer:
        (r.status === "offered" || r.status === "requested") && r.offerMode && r.offeredAt
          ? {
              mode: r.offerMode,
              windowDays: r.windowDays,
              offeredAt: r.offeredAt,
              slots: slots.map((at) => ({ at, passed: at.getTime() <= now.getTime() })),
              allPassed: r.offerMode === "slots" && slots.length > 0 && slots.every((s) => s.getTime() <= now.getTime()),
              noneWorkAt: r.noneWorkAt,
              noneWorkNote: r.noneWorkNote,
              requested:
                r.status === "requested" && r.requestedStartsAt && r.requestedAt
                  ? {
                      startsAt: r.requestedStartsAt,
                      at: r.requestedAt,
                      passed: r.requestedStartsAt.getTime() <= now.getTime(),
                      backup: r.backupStartsAt ? { startsAt: r.backupStartsAt, passed: r.backupStartsAt.getTime() <= now.getTime() } : null,
                      backupRound: r.firstDeclinedAt !== null,
                      group: null,
                    }
                  : null,
            }
          : null,
      fallbackAt: r.status === "scheduled" && r.fallbackAt && !r.fallbackDismissedAt ? r.fallbackAt : null,
      note: r.note,
      interviewerNote: r.interviewerNote,
      interviewerIds: people.filter((p) => p.interviewId === r.id).map((p) => p.userId),
      lockedInterviewerId: r.calendarOwnerId ?? r.scheduledBy,
      googleChange: r.googleChange,
      cancelledByName: r.cancelledBy ? (cancellers.get(r.cancelledBy) ?? null) : null,
    };
  });
}
