// Connects the church's Google Calendar: the start of the flow and its callback.

import { v7 as uuidv7 } from "uuid";
import { assertAccess, isAccessRefused, withAccess, type UserActor } from "./index";
import { recordAuditEvent } from "@/data/core/audit";
import { NotPermittedError } from "@/data/core/errors";
import { errorFields } from "@/data/core/log";
import { calendarConnection } from "@/data/hiring/schema";
import { can } from "@/data/identity/permissions";
import { getDb } from "@/data/platform/db";
import { connectionAad } from "@/data/platform/google-calendar/church-connection";
import { exchangeAuthorizationCode } from "@/data/platform/google-calendar/authorization";
import { googleConfig } from "@/data/platform/google-calendar/settings";
import { googleErrorFields } from "@/data/platform/google-calendar/errors";
import { hasRequiredScopes } from "@/data/platform/google-calendar/scopes";
import { sameText, verifyOAuthCookie } from "@/data/platform/google-calendar/oauth-handshake";
import { seal } from "@/data/platform/secret-box";
import { type CalendarNoticeCode, CALENDAR_NOTICES } from "./calendar-notices";
import { revokeQuietly } from "./calendar-revoke";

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
