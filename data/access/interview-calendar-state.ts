// Whether the church's calendar is connected, and whose it is.

import { eq } from "drizzle-orm";
import { type DbOrTx } from "@/data/core/audit";
import { user } from "@/data/core/schema";
import { calendarConnection } from "@/data/hiring/schema";
import { isGoogleConfigured } from "@/data/platform/google-calendar/settings";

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
