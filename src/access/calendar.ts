import { eq } from "drizzle-orm";
import { v7 as uuidv7 } from "uuid";
import { assertAccess, isAccessRefused, withAccess, type UserActor } from "./index";
import { recordAuditEvent } from "@/src/core/audit";
import { NotPermittedError } from "@/src/core/errors";
import { errorFields } from "@/src/core/log";
import { fail, ok, type ActionResult } from "@/src/core/result";
import { calendarConnection, schedulingSettings } from "@/src/hiring/schema";
import {
  changedSettingFields,
  parseSchedulingSettings,
  readSchedulingSettingsTx,
  type SchedulingSettings,
} from "@/src/hiring/scheduling-settings";
import { can } from "@/src/identity/permissions";
import { user } from "@/src/core/schema";
import { getDb } from "@/src/platform/db";
import { connectionAad } from "@/src/platform/google-calendar/church-connection";
import { exchangeAuthorizationCode, revoke } from "@/src/platform/google-calendar/authorization";
import { googleConfig } from "@/src/platform/google-calendar/settings";
import { googleErrorFields, googleErrorKind } from "@/src/platform/google-calendar/errors";
import { hasRequiredScopes } from "@/src/platform/google-calendar/scopes";
import { sameText, verifyOAuthCookie } from "@/src/platform/google-calendar/oauth-handshake";
import { open, seal } from "@/src/platform/secret-box";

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

/** The short results the connect flow shows on the tab, by code (the URL carries only the code, never text). */
export const CALENDAR_NOTICES = {
  connected: { tone: "success", text: "Calendar connected" },
  disconnected: { tone: "success", text: "Calendar disconnected" },
  cancelled: { tone: "info", text: "Connection cancelled" },
  failed: { tone: "danger", text: "That didn't work. Try connecting again." },
  scopes: { tone: "danger", text: "Allow calendar access to connect" },
  offline: { tone: "danger", text: "Google didn't give the app offline access. Try again." },
  disconnect_first: { tone: "danger", text: "Disconnect the current calendar first" },
  not_set_up: { tone: "info", text: "Google Calendar isn't set up for this app yet" },
  not_connector: { tone: "danger", text: "Only the person who connected the calendar, or an admin, can reconnect it." },
  invalid_client: { tone: "danger", text: "Google didn't accept the app's client ID or secret. Re-check GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Cloudflare." },
  redirect_mismatch: { tone: "danger", text: "The redirect address in Google Cloud doesn't match this app." },
  expired: { tone: "danger", text: "The sign-in expired. Try connecting again." },
} as const;
export type CalendarNoticeCode = keyof typeof CALENDAR_NOTICES;

export function isCalendarNotice(code: string | null | undefined): code is CalendarNoticeCode {
  return typeof code === "string" && Object.hasOwn(CALENDAR_NOTICES, code);
}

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

/** E14-REQ-02: may this user start the flow? Refused (recorded) without `role.manage`; a connected calendar says to disconnect first. */
export async function startCalendarConnect(actor: UserActor | null): Promise<{ ok: true; userId: string } | { ok: false; notice: CalendarNoticeCode }> {
  const allowed = await assertAccess(actor, { permission: "role.manage", action: "calendar.connect_started", record: { type: "calendar_connection" } });
  const [row] = await getDb().select({ status: calendarConnection.status, connectedBy: calendarConnection.connectedBy }).from(calendarConnection).limit(1);
  if (row?.status === "connected") return { ok: false, notice: "disconnect_first" };
  // Reconnect replaces the connection, so it is held to Disconnect's rule: the connecting user or a user manager.
  if (row && row.connectedBy !== allowed.userId && !can(allowed, "user.manage")) return { ok: false, notice: "not_connector" };
  return { ok: true, userId: allowed.userId };
}

async function recordConnectFailure(actor: UserActor, rule: string): Promise<void> {
  await recordAuditEvent(getDb(), {
    actorUserId: actor.userId,
    action: "calendar.connect_failed",
    outcome: "refused",
    recordType: "calendar_connection",
    recordId: null,
    details: { rule },
  });
}

/** A failed revoke is logged by kind and never changes the answer (E14-REQ-05). */
async function revokeQuietly(token: string): Promise<boolean> {
  try {
    await revoke(token);
    return true;
  } catch (caught) {
    const kind = googleErrorKind(caught);
    console.warn("calendar.revoke_failed", { kind });
    return false;
  }
}

/** The notice for a refused code exchange: specific only for the three causes the manager can act on. */
function noticeForExchangeFailure(oauth: string | undefined): CalendarNoticeCode {
  if (oauth === "invalid_client") return "invalid_client";
  if (oauth === "redirect_uri_mismatch") return "redirect_mismatch";
  if (oauth === "invalid_grant") return "expired";
  return "failed";
}

export type CallbackInput = {
  /** The `hd_gcal_oauth` cookie's value, if the browser sent one. */
  cookie: string | null;
  code: string | null;
  state: string | null;
  /** The `error` Google put in the query (for example `access_denied`). */
  error: string | null;
  redirectUri: string;
  now?: Date;
};

/**
 * E14-REQ-03, 04: the OAuth callback. Needs `role.manage` (refused and recorded
 * otherwise). Checks the signed cookie and `state`, trades the code for tokens
 * (PKCE), checks the granted scopes and the offline refresh token, and only then
 * seals and stores the refresh token. Anything wrong stores nothing; the answer
 * is a notice code for the tab. Access tokens, codes and the id_token are never
 * stored or logged.
 */
export async function completeCalendarConnection(actor: UserActor | null, input: CallbackInput): Promise<{ notice: CalendarNoticeCode }> {
  const allowed = await assertAccess(actor, { permission: "role.manage", action: "calendar.connected", record: { type: "calendar_connection" } });
  const now = input.now ?? new Date();
  const config = googleConfig();
  if (!config) return { notice: "not_set_up" };

  const cookie = await verifyOAuthCookie(input.cookie, now);
  if (!cookie || cookie.userId !== allowed.userId) {
    await recordConnectFailure(allowed, "state_cookie");
    return { notice: "failed" };
  }
  if (!input.state || !sameText(cookie.state, input.state)) {
    await recordConnectFailure(allowed, "state_mismatch");
    return { notice: "failed" };
  }
  if (input.error) {
    await recordConnectFailure(allowed, "cancelled");
    return { notice: "cancelled" };
  }
  if (!input.code) {
    await recordConnectFailure(allowed, "no_code");
    return { notice: "failed" };
  }

  let authorization: Awaited<ReturnType<typeof exchangeAuthorizationCode>>;
  try {
    authorization = await exchangeAuthorizationCode({ code: input.code, codeVerifier: cookie.verifier, redirectUri: input.redirectUri });
  } catch (caught) {
    const fields = googleErrorFields(caught);
    console.warn("calendar.connect_exchange_failed", fields);
    await recordConnectFailure(allowed, "exchange_failed");
    return { notice: noticeForExchangeFailure(fields.oauth) };
  }

  const discard = authorization.refreshToken ?? authorization.accessToken;
  if (!hasRequiredScopes(authorization.scope)) {
    await revokeQuietly(discard);
    await recordConnectFailure(allowed, "scopes_missing");
    return { notice: "scopes" };
  }
  if (!authorization.refreshToken) {
    await revokeQuietly(discard);
    await recordConnectFailure(allowed, "no_refresh_token");
    return { notice: "offline" };
  }
  if (!authorization.email) {
    await revokeQuietly(discard);
    await recordConnectFailure(allowed, "no_email");
    return { notice: "failed" };
  }

  const id = uuidv7();
  const { refreshToken, email, scope } = authorization;
  try {
    const sealed = await seal(refreshToken, config.tokenKey, connectionAad(id));
    await withAccess<{ id: string; reconnected: boolean }>(
      allowed,
      {
        permission: "role.manage",
        action: "calendar.connected",
        allowedAction: (r) => (r.reconnected ? "calendar.reconnected" : "calendar.connected"),
        record: { type: "calendar_connection", id: (r) => r.id },
        details: (r) => ({ reconnected: r.reconnected }),
      },
      async (tx) => {
        const [existing] = await tx.select({ status: calendarConnection.status, connectedBy: calendarConnection.connectedBy }).from(calendarConnection).for("update").limit(1);
        if (existing?.status === "connected") throw new NotPermittedError("already_connected", CALENDAR_NOTICES.disconnect_first.text);
        if (existing && existing.connectedBy !== allowed.userId && !can(allowed, "user.manage")) throw new NotPermittedError("not_connector", CALENDAR_NOTICES.not_connector.text);
        if (existing) await tx.delete(calendarConnection);
        const at = new Date();
        await tx.insert(calendarConnection).values({
          id,
          provider: "google",
          googleEmail: email,
          scopes: scope,
          refreshTokenSealed: sealed,
          status: "connected",
          connectedBy: allowed.userId,
          connectedAt: at,
          createdAt: at,
          updatedAt: at,
        });
        return { id, reconnected: Boolean(existing) };
      },
    );
  } catch (caught) {
    // Another connection is live (or being made) for the same Google account: revoking would cut its grant, so don't.
    if (isAccessRefused(caught) && caught.rule === "already_connected") return { notice: "disconnect_first" };
    const code = (caught as { code?: unknown; cause?: { code?: unknown } })?.code ?? (caught as { cause?: { code?: unknown } })?.cause?.code;
    if (code === "23505") return { notice: "disconnect_first" };
    await revokeQuietly(discard);
    if (isAccessRefused(caught) && caught.rule === "not_connector") return { notice: "not_connector" };
    if (isAccessRefused(caught)) throw caught;
    console.error("calendar.connect_store_failed", errorFields(caught));
    await recordConnectFailure(allowed, "store_failed");
    return { notice: "failed" };
  }
  return { notice: "connected" };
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
