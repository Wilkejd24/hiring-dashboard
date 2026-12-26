// The 15-minute check for interviews changed or cancelled in Google Calendar.

import { and, asc, eq, sql } from "drizzle-orm";
import { recordSystemEvent } from "./index";
import { errorFields } from "@/data/core/log";
import { lockInterviewTx, markCancelledTx } from "@/data/hiring/interview-changes";
import { calendarConnection, interview } from "@/data/hiring/schema";
import { getDb } from "@/data/platform/db";
import { openEventReader } from "@/data/platform/google-calendar/events";
import { googleErrorKind } from "@/data/platform/google-calendar/errors";
import { calendarStateTx } from "./interview-calendar-state";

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
