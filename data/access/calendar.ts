import { eq } from "drizzle-orm";
import { assertAccess, withAccess, type UserActor } from "./index";
import { NotPermittedError } from "@/data/core/errors";
import { fail, ok, type ActionResult } from "@/data/core/result";
import { calendarConnection, schedulingSettings } from "@/data/hiring/schema";
import {
  changedSettingFields,
  parseSchedulingSettings,
  readSchedulingSettingsTx,
  type SchedulingSettings,
} from "@/data/hiring/scheduling-settings";
import { can } from "@/data/identity/permissions";
import { user } from "@/data/core/schema";
import { getDb } from "@/data/platform/db";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { googleConfig } from "@/data/platform/google-calendar/settings";
import { open } from "@/data/platform/secret-box";
import { revokeQuietly } from "./calendar-revoke";

/**
 * Epic 14, story 14.1 (E14-REQ-01..08): what Settings > Calendar needs. Every
 * call needs `role.manage`; a refusal is recorded and thrown like the other
 * Settings pages. The connection is church configuration, not applicant data.
 *
 * Audit (INV-9): `calendar.connected`, `calendar.reconnected`,
 * `calendar.disconnected`, `calendar.connect_failed` (with a `rule`) and
 * `scheduling_settings.changed` (with the changed field names). Details hold
 * ids, rules and field names only: never a token, a code, an id_token, the
 * client secret or the Google address.
 */

export type CalendarConnectionView = {
  status: "connected" | "reconnect_needed";
  googleEmail: string;
  connectedByName: string;
  connectedAt: Date;
  reconnectNeededAt: Date | null;
  /** Disconnect is shown only to the person who connected and to users with `user.manage` (E14-REQ-05). */
  canDisconnect: boolean;
};

export type CalendarPage = {
  /** False when GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET or GOOGLE_TOKEN_KEY is missing (E14-REQ-07). */
  configured: boolean;
  connection: CalendarConnectionView | null;
  settings: SchedulingSettings;
};

/** E14-REQ-01, 06, 07: the tab's status and settings. A read of church configuration records no allowed event, as Settings > Website does. */
export async function getCalendarPage(actor: UserActor | null): Promise<CalendarPage> {
  const allowed = await assertAccess(actor, { permission: "role.manage", action: "calendar.viewed", record: { type: "calendar_connection" } });
  const db = getDb();
  const [row] = await db
    .select({
      status: calendarConnection.status,
      googleEmail: calendarConnection.googleEmail,
      connectedBy: calendarConnection.connectedBy,
      connectedByName: user.name,
      connectedAt: calendarConnection.connectedAt,
      reconnectNeededAt: calendarConnection.reconnectNeededAt,
    })
    .from(calendarConnection)
    .innerJoin(user, eq(user.id, calendarConnection.connectedBy))
    .limit(1);
  return {
    configured: googleConfig() !== null,
    connection: row
      ? {
          status: row.status,
          googleEmail: row.googleEmail,
          connectedByName: row.connectedByName,
          connectedAt: row.connectedAt,
          reconnectNeededAt: row.reconnectNeededAt,
          canDisconnect: row.connectedBy === allowed.userId || can(allowed, "user.manage"),
        }
      : null,
    settings: await readSchedulingSettingsTx(db),
  };
}

/**
 * E14-REQ-05: Disconnect. Only the person who connected, or a user with
 * `user.manage`, may (anyone else is refused and it is recorded). Revokes the
 * refresh token at Google first; a failed revoke is logged by kind and the row
 * is deleted anyway. Interviews are untouched.
 */
export async function disconnectCalendar(actor: UserActor | null): Promise<ActionResult<{ disconnected: boolean }>> {
  const allowed = await assertAccess(actor, { permission: "role.manage", action: "calendar.disconnected", record: { type: "calendar_connection" } });
  const db = getDb();
  const [row] = await db.select().from(calendarConnection).limit(1);
  if (!row) return ok({ disconnected: false });

  const request = { permission: "role.manage", action: "calendar.disconnected", record: { type: "calendar_connection", id: row.id } } as const;
  if (row.connectedBy !== allowed.userId && !can(allowed, "user.manage")) {
    // The rule refusal is recorded by withAccess, which throws AccessRefusedError.
    await withAccess(allowed, request, async () => {
      throw new NotPermittedError("not_connector", "Only the person who connected the calendar, or an admin, can disconnect it.");
    });
  }

  // Delete under the guarded transaction first; revoke only once the row is really gone.
  const gone = await withAccess(allowed, { ...request, details: { actor: "user" } }, async (tx) => {
    const deleted = await tx.delete(calendarConnection).where(eq(calendarConnection.id, row.id)).returning({ id: calendarConnection.id });
    return deleted.length > 0 ? { id: row.id } : null;
  });
  if (!gone) return ok({ disconnected: false });
  const config = googleConfig();
  const token = config ? await open(row.refreshTokenSealed, config.tokenKey, connectionAad(row.id)) : null;
  if (token) await revokeQuietly(token);
  else console.warn("calendar.revoke_failed", { kind: "no_token" });
  return ok({ disconnected: true });
}

/**
 * E14-REQ-06, 08: saves the scheduling settings. Every problem is a message
 * under its field and nothing is saved. Saving what is already saved changes
 * and records nothing.
 */
export async function saveSchedulingSettings(actor: UserActor | null, input: unknown): Promise<ActionResult<{ changed: string[] }>> {
  const allowed = await assertAccess(actor, { permission: "role.manage", action: "scheduling_settings.changed", record: { type: "scheduling_settings" } });
  const parsed = parseSchedulingSettings(input);
  if (!parsed.ok) return fail("invalid", "Fix the fields marked below.", parsed.errors);
  const next = parsed.settings;

  const result = await withAccess<{ changed: string[] } | null>(
    allowed,
    {
      permission: "role.manage",
      action: "scheduling_settings.changed",
      record: { type: "scheduling_settings", id: "1" },
      details: (r) => ({ fields: r.changed }),
    },
    async (tx) => {
      const current = await readSchedulingSettingsTx(tx);
      const changed = changedSettingFields(current, next);
      if (changed.length === 0) return null;
      const values = {
        workingHours: next.workingHours,
        lengthMinutes: next.lengthMinutes,
        bufferMinutes: next.bufferMinutes,
        minNoticeHours: next.minNoticeHours,
        lookaheadDays: next.lookaheadDays,
        slotStepMinutes: next.slotStepMinutes,
        updatedBy: allowed.userId,
        updatedAt: new Date(),
      };
      await tx.insert(schedulingSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: schedulingSettings.id, set: values });
      return { changed };
    },
  );
  return ok({ changed: result?.changed ?? [] });
}
