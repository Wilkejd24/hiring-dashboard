// Makes each call to Google over fetch, once, and reads only the fields the app uses.

import { CHURCH_TIME_ZONE } from "@/data/core/church-date";
import { GoogleCalendarError, oauthErrorOf } from "./errors";
import type { GoogleTransport, GoogleEvent } from "./transport";
import { requireConfig } from "./settings";
import { SELF_SCOPES, GOOGLE_SCOPES } from "./scopes";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const FREEBUSY_URL = "https://www.googleapis.com/calendar/v3/freeBusy";
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TIMEOUT_MS = 8000;

/** Turns an answer into a typed error, reading only the two fields that decide it. */
async function failureOf(response: Response): Promise<GoogleCalendarError> {
  let oauthError: unknown;
  let reason: unknown;
  try {
    const body = (await response.json()) as { error?: unknown };
    if (typeof body.error === "string") oauthError = body.error;
    else if (body.error && typeof body.error === "object") {
      const first = (body.error as { errors?: { reason?: unknown }[] }).errors?.[0];
      reason = first?.reason;
    }
  } catch {
    // An answer that is not JSON still has its status.
  }
  const status = response.status;
  if ((status === 400 || status === 401) && oauthError === "invalid_grant") return new GoogleCalendarError("invalid_grant", { status, oauth: "invalid_grant" });
  if (status === 404 || status === 410) return new GoogleCalendarError("not_found");
  if (status === 429 || status >= 500) return new GoogleCalendarError("unavailable");
  if (status === 403 && (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded")) return new GoogleCalendarError("unavailable");
  const detail = status >= 400 && status < 500 ? { status, oauth: oauthErrorOf(oauthError) } : undefined;
  return new GoogleCalendarError(status >= 400 && status < 500 && oauthError === "invalid_grant" ? "invalid_grant" : "refused", detail);
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    // A timeout, a dropped connection or DNS: all "Google didn't answer".
    throw new GoogleCalendarError("unavailable");
  }
}

function form(values: Record<string, string>): RequestInit {
  return { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(values).toString() };
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    throw new GoogleCalendarError("unavailable");
  }
}

export const realTransport: GoogleTransport = {
  async authorizeUrl({ state, codeChallenge, redirectUri: redirect, self }) {
    const url = new URL(AUTHORIZE_URL);
    const params: Record<string, string> = {
      response_type: "code",
      client_id: requireConfig().clientId,
      redirect_uri: redirect,
      scope: self ? SELF_SCOPES : GOOGLE_SCOPES,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
      access_type: "offline",
      prompt: "consent",
      ...(self ? {} : { include_granted_scopes: "true" }),
    };
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  },

  async exchangeCode({ code, codeVerifier, redirectUri: redirect }) {
    const config = requireConfig();
    const response = await send(
      TOKEN_URL,
      form({ grant_type: "authorization_code", code, code_verifier: codeVerifier, client_id: config.clientId, client_secret: config.clientSecret, redirect_uri: redirect }),
    );
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    if (typeof body.access_token !== "string") throw new GoogleCalendarError("refused");
    return {
      accessToken: body.access_token,
      refreshToken: typeof body.refresh_token === "string" && body.refresh_token ? body.refresh_token : undefined,
      scope: typeof body.scope === "string" ? body.scope : "",
      idToken: typeof body.id_token === "string" ? body.id_token : undefined,
    };
  },

  async refresh(refreshToken) {
    const config = requireConfig();
    const response = await send(TOKEN_URL, form({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: config.clientId, client_secret: config.clientSecret }));
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    if (typeof body.access_token !== "string") throw new GoogleCalendarError("refused");
    return { accessToken: body.access_token, refreshToken: typeof body.refresh_token === "string" && body.refresh_token ? body.refresh_token : undefined };
  },

  async freeBusy(accessToken, { timeMin, timeMax }) {
    const response = await send(FREEBUSY_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: [{ id: "primary" }] }),
    });
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    const primary = (body.calendars as Record<string, { busy?: unknown; errors?: { reason?: string }[] }> | undefined)?.primary;
    if (!primary) throw new GoogleCalendarError("not_found");
    if (primary.errors?.some((e) => e.reason === "notFound")) throw new GoogleCalendarError("not_found");
    if (primary.errors?.length) throw new GoogleCalendarError("refused");
    const busy = Array.isArray(primary.busy) ? primary.busy : [];
    return busy.flatMap((b) => {
      const block = b as { start?: unknown; end?: unknown };
      return typeof block.start === "string" && typeof block.end === "string" ? [{ start: block.start, end: block.end }] : [];
    });
  },

  async freeBusyCalendars(accessToken, { timeMin, timeMax }, ids) {
    const response = await send(FREEBUSY_URL, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify({ timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: ids.map((id) => ({ id })) }),
    });
    if (!response.ok) throw await failureOf(response);
    const body = await readJson(response);
    const calendars = (body.calendars ?? {}) as Record<string, { busy?: unknown; errors?: unknown[] } | undefined>;
    return Object.fromEntries(
      ids.map((id) => {
        const found = calendars[id];
        // Missing, errored or unreadable in any part: unknown, never free.
        if (!found || found.errors?.length || !Array.isArray(found.busy)) return [id, null];
        const blocks = found.busy.map((b) => b as { start?: unknown; end?: unknown });
        if (!blocks.every((b) => typeof b.start === "string" && typeof b.end === "string")) return [id, null];
        return [id, blocks.map((b) => ({ start: b.start as string, end: b.end as string }))];
      }),
    );
  },

  async revoke(token) {
    const response = await send(REVOKE_URL, form({ token }));
    if (!response.ok) throw await failureOf(response);
  },

  async insertEvent(accessToken, event) {
    const url = new URL(EVENTS_URL);
    url.searchParams.set("conferenceDataVersion", "1");
    url.searchParams.set("sendUpdates", "all");
    const body: Record<string, unknown> = {
      id: event.id,
      summary: event.summary,
      description: event.description,
      start: { dateTime: event.start.toISOString(), timeZone: "UTC" },
      end: { dateTime: event.end.toISOString(), timeZone: "UTC" },
      attendees: event.attendees.map((email) => ({ email })),
      guestsCanModify: false,
      // INV-8: the candidate must not see the staff interviewers' addresses.
      guestsCanSeeOtherGuests: false,
      ...(event.location ? { location: event.location } : {}),
      ...(event.meet ? { conferenceData: { createRequest: { requestId: event.id, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
    };
    const response = await send(url.toString(), {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    // 409: this id already exists (a retried insert whose answer was lost). The event is ours: read it.
    if (response.status === 409) return realTransport.getEvent(accessToken, event.id);
    if (!response.ok) throw await failureOf(response);
    return eventFrom(await readJson(response));
  },

  async getEvent(accessToken, eventId) {
    const url = new URL(`${EVENTS_URL}/${encodeURIComponent(eventId)}`);
    url.searchParams.set("conferenceDataVersion", "1");
    const response = await send(url.toString(), { method: "GET", headers: { authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw await failureOf(response);
    return eventFrom(await readJson(response));
  },

  async patchEvent(accessToken, eventId, patch) {
    const url = new URL(`${EVENTS_URL}/${encodeURIComponent(eventId)}`);
    url.searchParams.set("conferenceDataVersion", "1");
    url.searchParams.set("sendUpdates", patch.sendUpdates);
    const body: Record<string, unknown> = {
      summary: patch.summary,
      description: patch.description,
      location: patch.location ?? null,
      start: { dateTime: patch.start.toISOString(), timeZone: "UTC" },
      end: { dateTime: patch.end.toISOString(), timeZone: "UTC" },
      attendees: patch.attendees.map((email) => ({ email })),
      ...(patch.meet === "add" ? { conferenceData: { createRequest: { requestId: patch.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } } : {}),
      ...(patch.meet === "remove" ? { conferenceData: null } : {}),
    };
    const response = await send(url.toString(), {
      method: "PATCH",
      headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw await failureOf(response);
    return eventFrom(await readJson(response));
  },

  async deleteEvent(accessToken, eventId, sendUpdates) {
    const url = new URL(`${EVENTS_URL}/${encodeURIComponent(eventId)}`);
    url.searchParams.set("sendUpdates", sendUpdates);
    const response = await send(url.toString(), { method: "DELETE", headers: { authorization: `Bearer ${accessToken}` } });
    if (!response.ok) throw await failureOf(response);
  },
};

/** Reads only the fields the app uses from an event resource; anything unexpected is `refused`. */
function eventFrom(body: Record<string, unknown>): GoogleEvent {
  const when = (value: unknown): Date | null => {
    const text = (value as { dateTime?: unknown } | undefined)?.dateTime;
    if (typeof text !== "string") return null;
    const at = new Date(text);
    return Number.isNaN(at.getTime()) ? null : at;
  };
  const start = when(body.start);
  const end = when(body.end);
  const gone = body.status === "cancelled";
  if (typeof body.id !== "string" || (!gone && (!start || !end))) throw new GoogleCalendarError("refused");
  const conference = body.conferenceData as { createRequest?: { status?: { statusCode?: unknown } }; entryPoints?: { entryPointType?: unknown; uri?: unknown }[] } | undefined;
  const code = conference?.createRequest?.status?.statusCode;
  const video = conference?.entryPoints?.find((e) => e.entryPointType === "video" && typeof e.uri === "string")?.uri;
  const link = typeof video === "string" ? video : typeof body.hangoutLink === "string" ? body.hangoutLink : null;
  const meetUrl = link && link.startsWith("https://meet.google.com/") ? link : null;
  return {
    id: body.id,
    iCalUid: typeof body.iCalUID === "string" ? body.iCalUID : `${body.id}@google.com`,
    sequence: typeof body.sequence === "number" ? body.sequence : 0,
    status: body.status === "cancelled" ? "cancelled" : body.status === "tentative" ? "tentative" : "confirmed",
    // A cancelled event can come back without times (story 14.3); they are not used then.
    start: start ?? new Date(0),
    end: end ?? new Date(0),
    meetUrl,
    meetStatus: meetUrl ? "success" : code === "pending" ? "pending" : code === "failure" ? "failure" : conference ? "pending" : null,
  };
}
