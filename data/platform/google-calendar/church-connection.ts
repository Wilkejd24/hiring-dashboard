// The church calendar's connection: a fresh access token for each use, and Reconnect needed when Google refuses.

import { and, eq } from "drizzle-orm";
import { recordAuditEvent } from "@/data/core/audit";
import { calendarConnection } from "@/data/hiring/schema";
import { getDb } from "../db";
import { open, seal } from "../secret-box";
import { requireConfig } from "./settings";
import { GoogleCalendarError } from "./errors";
import { withRetry, transport } from "./retrying-transport";

/** The additional data a connection's sealed token is bound to. */
export function connectionAad(connectionId: string): string {
  return `calendar_connection:${connectionId}`;
}

/** E14-REQ-04: `invalid_grant` keeps the row and sets Reconnect needed, once, with one audit event (ids only). */
async function markReconnectNeeded(connectionId: string): Promise<void> {
  await getDb().transaction(async (tx) => {
    const updated = await tx
      .update(calendarConnection)
      .set({ status: "reconnect_needed", reconnectNeededAt: new Date(), updatedAt: new Date() })
      .where(and(eq(calendarConnection.id, connectionId), eq(calendarConnection.status, "connected")))
      .returning({ id: calendarConnection.id });
    if (updated.length === 0) return;
    await recordAuditEvent(tx, {
      actorUserId: null,
      action: "calendar.reconnect_needed",
      outcome: "allowed",
      recordType: "calendar_connection",
      recordId: connectionId,
      details: { actor: "system" },
    });
  });
}

/**
 * A fresh access token for the connected calendar, fetched for this use and not
 * stored (E14, D14-4). `invalid_grant` (a revoked or unreadable refresh token)
 * sets Reconnect needed and is thrown. A new refresh token in the answer is
 * sealed and saved under a row lock (G4).
 */
export async function accessToken(): Promise<string> {
  const config = requireConfig();
  const db = getDb();
  const [row] = await db.select().from(calendarConnection).limit(1);
  if (!row) throw new GoogleCalendarError("not_found");
  if (row.status !== "connected") throw new GoogleCalendarError("invalid_grant");
  const refreshToken = await open(row.refreshTokenSealed, config.tokenKey, connectionAad(row.id));
  if (!refreshToken) {
    await markReconnectNeeded(row.id);
    throw new GoogleCalendarError("invalid_grant");
  }
  let answer: { accessToken: string; refreshToken?: string };
  try {
    answer = await withRetry(() => transport().refresh(refreshToken));
  } catch (caught) {
    if (caught instanceof GoogleCalendarError && caught.kind === "invalid_grant") await markReconnectNeeded(row.id);
    throw caught;
  }
  if (answer.refreshToken && answer.refreshToken !== refreshToken) {
    const sealed = await seal(answer.refreshToken, config.tokenKey, connectionAad(row.id));
    await db.transaction(async (tx) => {
      const [locked] = await tx.select({ id: calendarConnection.id }).from(calendarConnection).where(eq(calendarConnection.id, row.id)).for("update");
      if (!locked) return;
      await tx.update(calendarConnection).set({ refreshTokenSealed: sealed, updatedAt: new Date() }).where(eq(calendarConnection.id, row.id));
    });
  }
  return answer.accessToken;
}
