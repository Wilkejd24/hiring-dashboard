// Reads when the church calendar, colleagues and a staff member are busy.

import { eq } from "drizzle-orm";
import { staffCalendarConnection } from "@/data/hiring/schema";
import { getDb } from "../db";
import { open, seal } from "../secret-box";
import type { BusyBlock } from "./transport";
import { accessToken } from "./church-connection";
import { withRetry, transport } from "./retrying-transport";
import { requireConfig } from "./settings";
import { GoogleCalendarError } from "./errors";

/** The connected calendar's busy blocks between two moments (E14-REQ-02). Story 14.2 reads them to suggest times. */
export async function freeBusy(timeMin: Date, timeMax: Date): Promise<BusyBlock[]> {
  const token = await accessToken();
  const blocks = await withRetry(() => transport().freeBusy(token, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() }));
  return blocks.flatMap((b) => {
    const start = new Date(b.start);
    const end = new Date(b.end);
    return Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) ? [] : [{ start, end }];
  });
}

// ---------------------------------------------------------------------------
// Story 15.1: colleagues' free/busy

function toBlocks(blocks: { start: string; end: string }[]): BusyBlock[] | null {
  const parsed = blocks.map((b) => ({ start: new Date(b.start), end: new Date(b.end) }));
  return parsed.some((b) => Number.isNaN(b.start.getTime()) || Number.isNaN(b.end.getTime())) ? null : parsed;
}

/** Google's limit on calendars in one free/busy request. */
const FREEBUSY_MAX_CALENDARS = 50;

/** Colleagues' busy blocks by address, read with the church connection. Null: Google won't show that calendar. */
export async function teamFreeBusy(timeMin: Date, timeMax: Date, emails: string[]): Promise<Map<string, BusyBlock[] | null>> {
  const result = new Map<string, BusyBlock[] | null>();
  if (emails.length === 0) return result;
  const token = await accessToken();
  const range = { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() };
  for (let i = 0; i < emails.length; i += FREEBUSY_MAX_CALENDARS) {
    const ids = emails.slice(i, i + FREEBUSY_MAX_CALENDARS);
    const answer = await withRetry(() => transport().freeBusyCalendars(token, range, ids));
    for (const id of ids) {
      const blocks = answer[id];
      result.set(id, blocks ? toBlocks(blocks) : null);
    }
  }
  return result;
}

/** The additional data a staff member's sealed token is bound to. */
export function staffConnectionAad(userId: string): string {
  return `staff_calendar_connection:${userId}`;
}

/** A staff member's own busy blocks, read with their own connection. `invalid_grant` marks it Reconnect needed. */
export async function ownFreeBusy(userId: string, timeMin: Date, timeMax: Date): Promise<BusyBlock[]> {
  const config = requireConfig();
  const db = getDb();
  const [row] = await db.select().from(staffCalendarConnection).where(eq(staffCalendarConnection.userId, userId));
  if (!row) throw new GoogleCalendarError("not_found");
  if (row.status !== "connected") throw new GoogleCalendarError("invalid_grant");
  try {
    const refreshToken = await open(row.refreshTokenSealed, config.tokenKey, staffConnectionAad(userId));
    if (!refreshToken) throw new GoogleCalendarError("invalid_grant");
    const answer = await withRetry(() => transport().refresh(refreshToken));
    if (answer.refreshToken && answer.refreshToken !== refreshToken) {
      const sealed = await seal(answer.refreshToken, config.tokenKey, staffConnectionAad(userId));
      await db.update(staffCalendarConnection).set({ refreshTokenSealed: sealed }).where(eq(staffCalendarConnection.userId, userId));
    }
    const blocks = await withRetry(() => transport().freeBusy(answer.accessToken, { timeMin: timeMin.toISOString(), timeMax: timeMax.toISOString() }));
    const parsed = toBlocks(blocks);
    if (!parsed) throw new GoogleCalendarError("refused");
    return parsed;
  } catch (caught) {
    if (caught instanceof GoogleCalendarError && caught.kind === "invalid_grant") {
      await db.update(staffCalendarConnection).set({ status: "reconnect_needed" }).where(eq(staffCalendarConnection.userId, userId));
    }
    throw caught;
  }
}
