// The fake Google that tests and end-to-end runs talk to.

import { CHURCH_TIME_ZONE } from "@/data/core/church-date";
import type { GoogleTransport, GoogleEvent, MeetStatus } from "./transport";
import { withFake, FAKE_SELF_CODE, FAKE_CODE, FAKE_SELF_ACCESS, FAKE_SELF_REFRESH, fakeIdToken, FAKE_ACCESS_TOKEN, FAKE_REFRESH_TOKEN, FAKE_ROTATED_REFRESH_TOKEN, fakeShouldFail, type FakeEvent, type FakeState } from "./fake-state";
import { SELF_SCOPES, GOOGLE_SCOPES } from "./scopes";
import { GoogleCalendarError } from "./errors";

export const fakeTransport: GoogleTransport = {
  async authorizeUrl({ state, codeChallenge, redirectUri: redirect, self }) {
    return withFake({ method: "GET", path: "/authorize", query: { code_challenge: codeChallenge, code_challenge_method: "S256", scope: self ? SELF_SCOPES : GOOGLE_SCOPES }, body: null }, () => {
      const url = new URL(redirect);
      url.searchParams.set("code", self ? FAKE_SELF_CODE : FAKE_CODE);
      url.searchParams.set("state", state);
      return url.toString();
    });
  },

  async exchangeCode({ code, codeVerifier }) {
    return withFake({ method: "POST", path: "/token", query: {}, body: { grant_type: "authorization_code", code, code_verifier: codeVerifier } }, async (state) => {
      if (code === FAKE_SELF_CODE) {
        return { accessToken: FAKE_SELF_ACCESS + state.email.toLowerCase(), refreshToken: FAKE_SELF_REFRESH + state.email.toLowerCase(), scope: SELF_SCOPES, idToken: await fakeIdToken(state.email) };
      }
      if (code !== FAKE_CODE) throw new GoogleCalendarError("invalid_grant");
      return {
        accessToken: FAKE_ACCESS_TOKEN,
        refreshToken: state.omitRefreshToken ? undefined : FAKE_REFRESH_TOKEN,
        scope: state.scope,
        idToken: await fakeIdToken(state.email),
      };
    });
  },

  async refresh(refreshToken) {
    return withFake({ method: "POST", path: "/token", query: {}, body: { grant_type: "refresh_token", refresh_token: refreshToken } }, (state) => {
      if (refreshToken.startsWith(FAKE_SELF_REFRESH)) {
        const email = refreshToken.slice(FAKE_SELF_REFRESH.length);
        if (state.calendars[email]?.revoked) throw new GoogleCalendarError("invalid_grant");
        return { accessToken: FAKE_SELF_ACCESS + email, refreshToken: undefined };
      }
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      return { accessToken: FAKE_ACCESS_TOKEN, refreshToken: state.rotateRefreshToken ? FAKE_ROTATED_REFRESH_TOKEN : undefined };
    });
  },

  async freeBusy(accessToken, { timeMin, timeMax }) {
    return withFake({ method: "POST", path: "/calendar/v3/freeBusy", query: {}, body: { timeMin, timeMax, timeZone: CHURCH_TIME_ZONE, items: [{ id: "primary" }] } }, (state) => {
      if (accessToken.startsWith(FAKE_SELF_ACCESS)) return state.calendars[accessToken.slice(FAKE_SELF_ACCESS.length)]?.busy ?? [];
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (state.freeBusyFailures > 0) {
        state.freeBusyFailures -= 1;
        throw new GoogleCalendarError("unavailable");
      }
      return state.busy;
    });
  },

  async freeBusyCalendars(_accessToken, { timeMin, timeMax }, ids) {
    return withFake({ method: "POST", path: "/calendar/v3/freeBusy", query: {}, body: { timeMin, timeMax, items: ids.map((id) => ({ id })) } }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      return Object.fromEntries(
        ids.map((id) => {
          const found = state.calendars[id.toLowerCase()];
          return [id, found?.unreadable ? null : (found?.busy ?? [])];
        }),
      );
    });
  },

  async revoke(token) {
    return withFake({ method: "POST", path: "/revoke", query: {}, body: { token } }, (state) => {
      if (state.revokeStatus >= 500) throw new GoogleCalendarError("unavailable");
      if (state.revokeStatus >= 400) throw new GoogleCalendarError("refused");
      if (!token.startsWith(FAKE_SELF_REFRESH)) state.revoked = true;
    });
  },

  async insertEvent(_accessToken, event) {
    const body = {
      id: event.id,
      summary: event.summary,
      description: event.description,
      location: event.location ?? null,
      start: event.start.toISOString(),
      end: event.end.toISOString(),
      attendees: event.attendees.map((email) => ({ email })),
      conferenceData: event.meet ? { createRequest: { requestId: event.id, conferenceSolutionKey: { type: "hangoutsMeet" } } } : null,
    };
    return withFake({ method: "POST", path: "/calendar/v3/calendars/primary/events", query: { conferenceDataVersion: "1", sendUpdates: "all" }, body }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (fakeShouldFail(event.attendees)) throw new GoogleCalendarError("unavailable");
      const existing = state.events[event.id];
      const record: FakeEvent = existing ?? {
        id: event.id,
        iCalUid: `${event.id}@google.com`,
        sequence: 0,
        status: "confirmed",
        start: event.start.toISOString(),
        end: event.end.toISOString(),
        meet: event.meet,
        meetUrl: event.meet ? `https://meet.google.com/${event.id.slice(0, 3)}-${event.id.slice(3, 7)}-${event.id.slice(7, 10)}` : null,
        attendees: event.attendees,
      };
      state.events[event.id] = record;
      return fakeEventResult(state, record);
    });
  },

  async getEvent(_accessToken, eventId) {
    return withFake({ method: "GET", path: `/calendar/v3/calendars/primary/events/${eventId}`, query: { conferenceDataVersion: "1" }, body: null }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      const record = state.events[eventId];
      if (!record) throw new GoogleCalendarError("not_found");
      return fakeEventResult(state, record);
    });
  },

  async patchEvent(_accessToken, eventId, patch) {
    const body = {
      summary: patch.summary,
      description: patch.description,
      location: patch.location,
      start: patch.start.toISOString(),
      end: patch.end.toISOString(),
      attendees: patch.attendees.map((email) => ({ email })),
      conferenceData: patch.meet === "add" ? { createRequest: { requestId: patch.requestId, conferenceSolutionKey: { type: "hangoutsMeet" } } } : patch.meet === "remove" ? null : undefined,
    };
    return withFake(
      { method: "PATCH", path: `/calendar/v3/calendars/primary/events/${eventId}`, query: { conferenceDataVersion: "1", sendUpdates: patch.sendUpdates }, body },
      (state) => {
        if (state.revoked) throw new GoogleCalendarError("invalid_grant");
        if (fakeShouldFail(patch.attendees)) throw new GoogleCalendarError("unavailable");
        const record = state.events[eventId];
        if (!record) throw new GoogleCalendarError("not_found");
        record.start = patch.start.toISOString();
        record.end = patch.end.toISOString();
        record.attendees = patch.attendees;
        record.sequence += 1;
        if (patch.meet === "add") {
          record.meet = true;
          record.meetUrl = `https://meet.google.com/${eventId.slice(0, 3)}-${eventId.slice(3, 7)}-${eventId.slice(7, 10)}`;
        } else if (patch.meet === "remove") {
          record.meet = false;
          record.meetUrl = null;
        }
        return fakeEventResult(state, record);
      },
    );
  },

  async deleteEvent(_accessToken, eventId, sendUpdates) {
    return withFake({ method: "DELETE", path: `/calendar/v3/calendars/primary/events/${eventId}`, query: { sendUpdates }, body: null }, (state) => {
      if (state.revoked) throw new GoogleCalendarError("invalid_grant");
      if (!state.events[eventId]) throw new GoogleCalendarError("not_found");
      delete state.events[eventId];
    });
  },
};

/** The answer for an event read: a Meet link is `pending` for the configured number of reads, then ready. */
function fakeEventResult(state: FakeState, record: FakeEvent): GoogleEvent {
  let meetStatus: MeetStatus | null = null;
  let meetUrl: string | null = null;
  if (record.meet) {
    if (state.meetNeverReady || state.meetPendingReads > 0) {
      if (!state.meetNeverReady) state.meetPendingReads -= 1;
      meetStatus = "pending";
    } else {
      meetStatus = "success";
      meetUrl = record.meetUrl;
    }
  }
  return {
    id: record.id,
    iCalUid: record.iCalUid,
    sequence: record.sequence,
    status: record.status,
    start: new Date(record.start),
    end: new Date(record.end),
    meetUrl,
    meetStatus,
  };
}
