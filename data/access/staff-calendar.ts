import { eq } from "drizzle-orm";
import { assertAccess, withAccess, type UserActor } from "./index";
import { readStaffBusy, type ReadBy } from "./team-availability";
import { recordAuditEvent } from "@/data/core/audit";
import { errorFields } from "@/data/core/log";
import { ok, type ActionResult } from "@/data/core/result";
import { calendarConnection, staffCalendarConnection } from "@/data/hiring/schema";
import { activeStaffTx } from "@/data/hiring/interview-staff";
import { getDb } from "@/data/platform/db";
import { exchangeAuthorizationCode, revoke } from "@/data/platform/google-calendar/authorization";
import { FREEBUSY_SCOPE } from "@/data/platform/google-calendar/scopes";
import { googleConfig } from "@/data/platform/google-calendar/settings";
import { googleErrorFields, googleErrorKind } from "@/data/platform/google-calendar/errors";
import { sameText, verifyOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { staffConnectionAad } from "@/data/platform/google-calendar/free-busy";
import { open, seal } from "@/data/platform/secret-box";
import type { CallbackInput } from "./calendar-connect";

/**
 * Epic 15, story 15.1 (E15-REQ-02, 04): a staff member's own calendar
 * connection (free/busy only), and which calendars can be read. Every role
 * that may view candidates may connect or disconnect their own; nobody can touch someone else's.
 * Audit: ids, rules and field names only, never a token or an address.
 */

// Calendars are read only to time interviews, so this is for those who may take part in hiring, not for Staff (story 19.1).
const SELF = "candidate.view";

export const OWN_CALENDAR_NOTICES = {
  connected: { tone: "success", text: "Your calendar is connected" },
  disconnected: { tone: "success", text: "Your calendar is disconnected" },
  cancelled: { tone: "info", text: "Connection cancelled" },
  failed: { tone: "danger", text: "That didn't work. Try connecting again." },
  scopes: { tone: "danger", text: "Allow free/busy access to connect" },
  church: { tone: "info", text: "That Google account is the church calendar the app already reads. Sign in with your own account." },
  not_set_up: { tone: "info", text: "Google Calendar isn't set up for this app yet" },
} as const;
export type OwnCalendarNoticeCode = keyof typeof OWN_CALENDAR_NOTICES;

export function isOwnCalendarNotice(code: string | null | undefined): code is OwnCalendarNoticeCode {
  return typeof code === "string" && Object.hasOwn(OWN_CALENDAR_NOTICES, code);
}

export type OwnCalendar = { configured: boolean; connection: { status: "connected" | "reconnect_needed"; googleEmail: string } | null };

export async function getOwnCalendar(actor: UserActor | null): Promise<OwnCalendar> {
  const allowed = await assertAccess(actor, { permission: SELF, action: "calendar.self_viewed", record: { type: "staff_calendar_connection" } });
  const [row] = await getDb()
    .select({ status: staffCalendarConnection.status, googleEmail: staffCalendarConnection.googleEmail })
    .from(staffCalendarConnection)
    .where(eq(staffCalendarConnection.userId, allowed.userId));
  return { configured: googleConfig() !== null, connection: row ?? null };
}

export async function startOwnCalendarConnect(actor: UserActor | null): Promise<{ userId: string }> {
  const allowed = await assertAccess(actor, { permission: SELF, action: "calendar.self_connect_started", record: { type: "staff_calendar_connection" } });
  return { userId: allowed.userId };
}

/** True when this Google address is the church connection's: revoking a token for it would cut that connection too. */
async function isChurchAccount(email: string): Promise<boolean> {
  const [row] = await getDb().select({ googleEmail: calendarConnection.googleEmail }).from(calendarConnection).limit(1);
  return row?.googleEmail.toLowerCase() === email.toLowerCase();
}

async function revokeQuietly(token: string): Promise<void> {
  try {
    await revoke(token);
  } catch (caught) {
    const kind = googleErrorKind(caught);
    console.warn("calendar.revoke_failed", { kind });
  }
}

/** The OAuth callback for a staff member's own calendar: checks the signed cookie and `state`, then stores the sealed refresh token or nothing. */
export async function completeOwnCalendarConnection(actor: UserActor | null, input: CallbackInput): Promise<{ notice: OwnCalendarNoticeCode }> {
  const allowed = await assertAccess(actor, { permission: SELF, action: "calendar.self_connected", record: { type: "staff_calendar_connection" } });
  const config = googleConfig();
  if (!config) return { notice: "not_set_up" };
  const fail = async (rule: string, notice: OwnCalendarNoticeCode = "failed") => {
    await recordAuditEvent(getDb(), {
      actorUserId: allowed.userId,
      action: "calendar.connect_failed",
      outcome: "refused",
      recordType: "staff_calendar_connection",
      recordId: allowed.userId,
      details: { rule },
    });
    return { notice };
  };

  const cookie = await verifyOAuthCookie(input.cookie, input.now ?? new Date());
  if (!cookie?.self || cookie.userId !== allowed.userId) return fail("state_cookie");
  if (!input.state || !sameText(cookie.state, input.state)) return fail("state_mismatch");
  if (input.error) return fail("cancelled", "cancelled");
  if (!input.code) return fail("no_code");

  let authorization: Awaited<ReturnType<typeof exchangeAuthorizationCode>>;
  try {
    authorization = await exchangeAuthorizationCode({ code: input.code, codeVerifier: cookie.verifier, redirectUri: input.redirectUri });
  } catch (caught) {
    console.warn("calendar.connect_exchange_failed", googleErrorFields(caught));
    return fail("exchange_failed");
  }
  const { refreshToken, email, scope } = authorization;
  if (email && (await isChurchAccount(email))) return fail("church_account", "church");
  const granted = scope.split(/\s+/).includes(FREEBUSY_SCOPE);
  if (!granted || !refreshToken || !email) {
    await revokeQuietly(refreshToken ?? authorization.accessToken);
    return fail(granted ? "no_refresh_token" : "scopes_missing", granted ? "failed" : "scopes");
  }

  try {
    const sealed = await seal(refreshToken, config.tokenKey, staffConnectionAad(allowed.userId));
    await withAccess(allowed, { permission: SELF, action: "calendar.self_connected", record: { type: "staff_calendar_connection", id: allowed.userId } }, async (tx) => {
      const values = { googleEmail: email, refreshTokenSealed: sealed, status: "connected" as const, connectedAt: new Date() };
      await tx.insert(staffCalendarConnection).values({ userId: allowed.userId, ...values }).onConflictDoUpdate({ target: staffCalendarConnection.userId, set: values });
      return true;
    });
  } catch (caught) {
    await revokeQuietly(refreshToken);
    console.error("calendar.connect_store_failed", errorFields(caught));
    return fail("store_failed");
  }
  return { notice: "connected" };
}

export async function disconnectOwnCalendar(actor: UserActor | null): Promise<ActionResult<{ disconnected: boolean }>> {
  const allowed = await assertAccess(actor, { permission: SELF, action: "calendar.self_disconnected", record: { type: "staff_calendar_connection" } });
  const gone = await withAccess(allowed, { permission: SELF, action: "calendar.self_disconnected", record: { type: "staff_calendar_connection", id: allowed.userId } }, async (tx) => {
    const [row] = await tx.delete(staffCalendarConnection).where(eq(staffCalendarConnection.userId, allowed.userId)).returning();
    return row ?? null;
  });
  if (!gone) return ok({ disconnected: false });
  const config = googleConfig();
  const token = config ? await open(gone.refreshTokenSealed, config.tokenKey, staffConnectionAad(allowed.userId)) : null;
  if (token && !(await isChurchAccount(gone.googleEmail))) await revokeQuietly(token);
  return ok({ disconnected: true });
}

export type TeamCalendar = { id: string; name: string; status: "read" | "unreadable"; by: ReadBy | "owner" | null };

/** E15-REQ-04: whether each active staff member's calendar can be read now. Null when the church calendar isn't connected. */
export async function getTeamCalendars(actor: UserActor | null): Promise<TeamCalendar[] | null> {
  await assertAccess(actor, { permission: "role.manage", action: "calendar.viewed", record: { type: "calendar_connection" } });
  const db = getDb();
  const [connection] = await db.select({ ownerId: calendarConnection.connectedBy, status: calendarConnection.status }).from(calendarConnection).limit(1);
  if (connection?.status !== "connected" || !googleConfig()) return null;
  const staff = await db.transaction((tx) => activeStaffTx(tx));
  const from = new Date();
  const read = await readStaffBusy(db, staff.filter((s) => s.id !== connection.ownerId), from, new Date(from.getTime() + 86_400_000));
  return staff.map((s) => {
    if (s.id === connection.ownerId) return { id: s.id, name: s.name, status: "read", by: "owner" };
    const found = read.get(s.id);
    return { id: s.id, name: s.name, status: found?.busy ? "read" : "unreadable", by: found?.by ?? null };
  });
}
