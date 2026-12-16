---
id: 1
type: story
title: "Connect Google Calendar"
parent: epic-interview-scheduling
covers: [E14-REQ-01, E14-REQ-02, E14-REQ-03, E14-REQ-04, E14-REQ-05, E14-REQ-06, E14-REQ-07, E14-REQ-08]
okrs: []
invariants: [INV-9, INV-10]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [epic-website-and-job-boards]
refined: true
hitl: true
risk: high
---

# Connect Google Calendar

## Description

The hiring manager connects their Google Calendar once, in Settings › Calendar. The tab shows which account is connected, offers Disconnect, and says when Google stopped accepting the connection (Reconnect needed). The same tab holds the scheduling settings: working hours, interview length, buffer, minimum notice, lookahead and slot step.

This story proves the riskiest path first: the OAuth flow, the encrypted refresh token and the first call to Google. Nothing is scheduled yet. Story 2 reads the settings and free/busy.

**Data:** migration `0044_calendar_connection.sql` (`calendar_connection`, `scheduling_settings`). **Size:** M. **After:** Epic 13 (website and job boards) done.
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 1, Person steps 1–8, D14-1, D14-4, D14-5; [research](../research-interview-scheduling.md) "Update" (scopes, Internal app, tokens), G1, G4, G5. **Design:** no UX companion for this epic; follow `docs/brand/DESIGN.md` (Card, Button, Input, Select, status Chip) and the existing Settings tabs.
**Person:** the Google Cloud and Workspace admin setup, the first connection, and one test event (see Person check).

## Requirements

- **Data model (`0044_calendar_connection.sql`).** In `src/hiring/schema.ts`. Not applicant data: never in a candidate or system export.
  - `calendar_connection` (at most one row):
    - `id` uuid primary key (v7, made in the app);
    - `singleton` boolean not null default true, check `singleton`, unique (only one row can exist);
    - `provider` text not null, check `provider = 'google'`;
    - `google_email` text not null, at most 254 characters;
    - `scopes` text not null (the granted scopes, space-separated, as Google returned them);
    - `refresh_token_sealed` bytea not null (`IV || ciphertext+tag`, see secret box below);
    - `key_version` smallint not null default 1;
    - `status` text not null, check in (`connected`, `reconnect_needed`);
    - `reconnect_needed_at` timestamptz null; check `(status = 'reconnect_needed') = (reconnect_needed_at is not null)`;
    - `connected_by` uuid not null → `user.id`;
    - `connected_at` timestamptz not null;
    - `created_at`, `updated_at` timestamptz not null default now.
  - `scheduling_settings` (at most one row; a missing row reads as the defaults):
    - `id` smallint primary key default 1, check `id = 1`;
    - `working_hours` jsonb not null: keys `mon`..`sun`, each `null` (day off) or `{ "start": "HH:MM", "end": "HH:MM" }`;
    - `length_minutes` integer not null default 60, check 15–240;
    - `buffer_minutes` integer not null default 15, check 0–120 (applied before and after);
    - `min_notice_hours` integer not null default 24, check 0–336;
    - `lookahead_days` integer not null default 14, check 1–60;
    - `slot_step_minutes` integer not null default 30, check in (15, 30, 60);
    - `updated_by` uuid null → `user.id`; `updated_at` timestamptz not null default now.
- **E14-REQ-01 — Calendar tab.**
  - `settingsTabsFor` shall list "Calendar" (`/settings/calendar`) for users with `role.manage`, after "Message templates".
  - The Calendar page shall refuse users without `role.manage` with the existing Refused view, and record the refusal.
  - The page shall show "Not connected" when no `calendar_connection` row exists.
  - The page shall show "Connected as <google_email> by <user name> since <date>" when the row is `connected`.
  - The page shall show "Reconnect needed" with a Reconnect button when the row is `reconnect_needed`.
- **E14-REQ-02 — Start the OAuth flow.**
  - "Connect Google Calendar" shall POST to `/settings/calendar/connect` (same-origin check, `role.manage`).
  - The connect route shall make a random `state` (32 bytes) and a PKCE `code_verifier` (43–128 characters, RFC 7636).
  - The connect route shall set cookie `hd_gcal_oauth` holding state, verifier, user id and expiry, HMAC-SHA256 signed.
  - The cookie shall be `HttpOnly`, `SameSite=Lax`, `Secure` when the app URL is https, `Path=/settings/calendar`, `Max-Age=600`.
  - The connect route shall answer 303 to `https://accounts.google.com/o/oauth2/v2/auth` with the parameters below.
  - Parameters: `response_type=code`, `client_id`, `redirect_uri`, `scope`, `state`, `code_challenge` (S256), `code_challenge_method=S256`, `access_type=offline`, `prompt=consent`, `include_granted_scopes=true`.
  - `redirect_uri` shall be `BETTER_AUTH_URL` + `/settings/calendar/callback`.
  - `GOOGLE_SCOPES` in `src/platform/google-calendar.ts` shall be the one constant `openid email https://www.googleapis.com/auth/calendar.freebusy https://www.googleapis.com/auth/calendar.events.owned`.
  - IF a connection row exists in `connected` status, THEN the connect route shall refuse with "Disconnect the current calendar first".
  - WHILE the row is `reconnect_needed`, the connect route shall run the same flow (Reconnect).
- **E14-REQ-03 — Callback and token storage.**
  - `GET /settings/calendar/callback` shall need a staff session with `role.manage`.
  - IF the state cookie is missing, expired, badly signed or another user's, THEN the callback shall store nothing and show "That didn't work. Try connecting again."
  - IF the cookie's `state` differs from the query `state`, THEN the callback shall store nothing and show the same message.
  - IF the query has `error` (for example `access_denied`), THEN the callback shall store nothing and show "Connection cancelled".
  - The callback shall clear the `hd_gcal_oauth` cookie on every answer.
  - The callback shall POST to `https://oauth2.googleapis.com/token` with `grant_type=authorization_code`, `code`, `code_verifier`, `client_id`, `client_secret`, `redirect_uri`.
  - The callback shall read `email` from the `id_token` payload returned by that call.
  - IF the granted `scope` lacks `calendar.freebusy` or `calendar.events.owned`, THEN the callback shall revoke the token, store nothing, and show "Allow calendar access to connect".
  - IF the answer has no `refresh_token`, THEN the callback shall store nothing and show "Google didn't give the app offline access. Try again."
  - The callback shall seal the refresh token with `src/platform/secret-box.ts` under `GOOGLE_TOKEN_KEY`, with the connection id as additional data.
  - The callback shall insert or replace the one row as `connected`, with email, scopes, connecting user and time.
  - The callback shall never store an access token, a code or the `id_token`.
  - The callback shall redirect to `/settings/calendar` with "Calendar connected".
- **Secret box (`src/platform/secret-box.ts`, new, pure Web Crypto).**
  - `seal(plain, key, aad)` shall use AES-256-GCM with a fresh random 96-bit IV per call and return `IV || ciphertext+tag`.
  - `open(sealed, key, aad)` shall return null for a wrong key, wrong `aad` or changed bytes, and never throw a message holding a value.
  - The secret box shall use `GOOGLE_TOKEN_KEY`, decoded from base64, as the key.
  - IF the key is not exactly 32 bytes, THEN both functions shall throw "GOOGLE_TOKEN_KEY is not set (32 bytes, base64)."
- **Google client (`src/platform/google-calendar.ts`, new).** Only this file talks to Google, with plain `fetch` (no SDK).
  - `accessToken()` shall POST `grant_type=refresh_token` to the token endpoint for each use, and never store the access token.
  - WHEN a refresh answer holds a new `refresh_token`, the client shall re-seal and save it under a row lock on `calendar_connection`.
  - `freeBusy(timeMin, timeMax)` shall POST `https://www.googleapis.com/calendar/v3/freeBusy` with `timeZone: "America/Chicago"` and `items: [{ id: "primary" }]`, and return the busy blocks.
  - `revoke(token)` shall POST `https://oauth2.googleapis.com/revoke` with form body `token=<refresh token>`.
  - Every call shall time out after 8 seconds.
  - WHEN Google answers 429, 5xx, or 403 with reason `rateLimitExceeded` or `userRateLimitExceeded`, the client shall retry twice, after 0.5 and 1 second.
  - The client shall return typed errors `invalid_grant`, `not_found`, `unavailable` and `refused`, holding no token, code or response body.
- **Test double.**
  - `setGoogleCalendarServiceForTests(fake | null)` shall swap the client for integration tests.
  - WHEN `GOOGLE_CALENDAR_TRANSPORT=fake`, the client shall use a fake that keeps its state in `GOOGLE_FAKE_FILE` (default `.data/google-fake.json`) and never calls Google.
  - The fake's authorize URL shall be the app's own callback with `code=fake-code` and the same `state`.
  - The fake shall record each call (method, path, query, body) with tokens replaced by `[token]`.
  - The fake shall answer `invalid_grant` while its state says the token is revoked, and 503 for an attendee address containing `gcal-fail`.
  - `playwright.config.ts` shall set `GOOGLE_CALENDAR_TRANSPORT=fake`, `GOOGLE_FAKE_FILE`, and dummy `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_KEY`.
- **E14-REQ-04 — invalid_grant.**
  - WHEN any Google call gets `invalid_grant`, the client shall set the row to `reconnect_needed` with `reconnect_needed_at` now.
  - The client shall keep the row and record `calendar.reconnect_needed` with the connection id only.
  - WHEN Reconnect completes, the callback shall replace the sealed token and set the row `connected`.
- **E14-REQ-05 — Disconnect.**
  - The tab shall show "Disconnect" only to the connecting user and to users with `user.manage`.
  - IF another user posts Disconnect, THEN the server shall refuse and record the refusal.
  - WHEN Disconnect is confirmed, the server shall call `revoke` with the refresh token.
  - IF revoke fails, THEN the server shall log `calendar.revoke_failed` with the error kind only and still disconnect.
  - WHEN Disconnect is confirmed, the server shall delete the `calendar_connection` row.
  - Disconnect shall change no interview (story 2 shows "Calendar disconnected: changes won't reach Google").
- **E14-REQ-06 — Scheduling settings.**
  - The tab shall show the settings form to users with `role.manage`, prefilled with the saved row or the defaults.
  - Defaults: Mon–Fri 09:00–17:00, Sat and Sun off, length 60, buffer 15, minimum notice 24 hours, lookahead 14 days, slot step 30.
  - The form shall show times as church time, labelled "Central Time".
  - IF a day's start is not before its end, THEN the server shall refuse with a field message.
  - IF a time is not on a 15-minute boundary, THEN the server shall refuse with a field message.
  - IF any number is outside its check range, THEN the server shall refuse with a field message.
  - `src/hiring/scheduling-settings.ts` shall export `readSchedulingSettingsTx` (row or defaults) and `parseSchedulingSettings`.
- **E14-REQ-07 — Not set up.**
  - IF `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` or `GOOGLE_TOKEN_KEY` is missing, THEN the tab shall hide Connect and show "Google Calendar isn't set up for this app yet".
  - The settings form shall still save in that case (the `.ics` path uses it).
  - `cloudflare-env.d.ts` and `.dev.vars.example` shall name the three secrets, with comments and no values.
- **E14-REQ-08 — Audit (INV-9).**
  - The server shall record `calendar.connected`, `calendar.reconnected`, `calendar.disconnected` and `calendar.connect_failed` (with a `rule`).
  - The server shall record `scheduling_settings.changed` with the names of the changed fields.
  - No audit detail or log line shall hold a token, a code, an `id_token`, a client secret or the Google email.

## Invariants & Boundaries

- INV-9 — every access recorded: connect, reconnect, disconnect, failures and settings changes are audited, ids and field names only.
- INV-10 — data protected: the refresh token is sealed with AES-256-GCM under a Worker secret; access tokens are never stored.
- No interview, free/busy display or event is made here; story 2 uses this connection.
- Only `src/platform/google-calendar.ts` reaches Google; integration and e2e tests never call Google.
- The OAuth callback is a cross-site GET, so it does not use `isSameSiteNavigation`; the signed state cookie and PKCE protect it.

### Files this story owns

- `db/migrations/0044_calendar_connection.sql` + meta
- `src/hiring/schema.ts` (`calendar_connection`, `scheduling_settings`)
- `src/platform/google-calendar.ts` (new), `src/platform/secret-box.ts` (new)
- `src/hiring/scheduling-settings.ts` (new), `src/access/calendar.ts` (new)
- `app/(staff)/settings/calendar/page.tsx`, `actions.ts`, `settings-form.tsx`, `connect/route.ts`, `callback/route.ts` (new)
- `app/(staff)/settings/tabs.ts` (one tab)
- `cloudflare-env.d.ts`, `.dev.vars.example` (three secret names)
- `playwright.config.ts` (env lines only)
- `tests/integration/secret-box.test.ts`, `google-calendar.test.ts`, `calendar-connection.test.ts`, `scheduling-settings.test.ts` (new); `tests/e2e/calendar-settings.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-01 | Hiring manager; interviewer opens `/settings/calendar` | Tab shown to the hiring manager; interviewer sees Refused, refusal audited | e2e |
| E14-REQ-02 URL | Press Connect | 303 to the authorize URL with all ten parameters; `code_challenge` = base64url(SHA-256(verifier)); scopes exactly the constant | integration |
| OAuth state | Callback with a changed `state`, an expired cookie, another user's cookie, no cookie | Nothing stored; "Try connecting again"; cookie cleared | integration |
| PKCE | Fake token endpoint records the exchange | `code_verifier` sent matches the challenge sent at connect | integration |
| E14-REQ-02 refuse | Connect while `connected` | "Disconnect the current calendar first"; no redirect to Google | integration |
| E14-REQ-03 | Fake flow end to end | Row `connected` with email, scopes, user, time; page shows Connected as … | e2e |
| E14-REQ-03 scopes | Fake grants only `openid email` | Revoke called; nothing stored; "Allow calendar access to connect" | integration |
| Encrypted at rest | Read the row after connect | `refresh_token_sealed` does not contain the token bytes; opens only with the key and the row id; two seals of one token differ | integration |
| Secret box | Wrong key; changed byte; other `aad`; 16-byte key | `open` returns null three times; key error thrown on the short key | integration |
| Token never logged | Full e2e connect, free/busy, disconnect | Server log and every audit detail hold no fake token, code or `id_token` value | e2e (server log) + integration |
| E14-REQ-04 | Fake set to revoked; call `freeBusy` | Row `reconnect_needed`; `calendar.reconnect_needed` audited; page shows Reconnect needed | integration + e2e |
| E14-REQ-04 reconnect | Reconnect through the fake | Row `connected`; new sealed token; `calendar.reconnected` | integration |
| E14-REQ-05 | Disconnect as the connecting user | Fake log shows POST `/revoke` with `token=[token]`; row gone | integration |
| E14-REQ-05 fail | Fake revoke answers 500 | Row still deleted; `calendar.revoke_failed` logged with kind only | integration |
| E14-REQ-05 who | Another hiring manager; an admin | No Disconnect for the other hiring manager; admin can | e2e |
| Retry | Fake answers 503 twice then 200 on free/busy | Result returned; 3 calls logged | integration |
| E14-REQ-06 | Save Tue 17:00–09:00; buffer 200; step 20 | Three field messages; row unchanged | integration |
| E14-REQ-06 defaults | No row | Form shows the defaults; `readSchedulingSettingsTx` returns them | integration |
| E14-REQ-07 | `GOOGLE_TOKEN_KEY` unset | Connect hidden; "isn't set up" shown; settings still save | integration |
| E14-REQ-08 | Connect, settings change, disconnect | The four events with ids and field names only | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, the hiring manager connects the church Google account in Settings › Calendar and sees "Connected as <email>"; Person check step 8 follows once story 2 is on the preview.

### Person check

1. Sign in to console.cloud.google.com **with a church Workspace account**, accept the terms, and create a project (for example "Hiring dashboard"). Check its parent is the church's organization, not "No organization".
2. APIs & Services › enable **Google Calendar API**.
3. OAuth consent screen: user type **Internal**, app name "Hiring dashboard", support email, the app's domain, and the four scopes of E14-REQ-02.
4. Credentials › **OAuth client ID** › Web application. Redirect URI: `https://hiring-dashboard-preview.justinwilke.workers.dev/settings/calendar/callback`. There is one Worker today, `hiring-dashboard-preview`, and it serves as production. Add another URI only if a second Worker is created. **Never send the client ID or secret through chat, email or BMad HQ.**
5. **The hiring manager** pastes `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into Cloudflare: Workers & Pages › hiring-dashboard-preview › Settings › Variables and Secrets › Add, type **Secret**. **BMad HQ** generates `GOOGLE_TOKEN_KEY` (32 random bytes, base64) and sets it as a secret on the same Worker through the Cloudflare API, without displaying it.
6. A Workspace super admin: Admin console › Security › API controls › Settings › Internal apps › **Trust internal apps** (or trust this client ID). Check that Meet lets outside people join. Changes can take up to 24 hours.
7. In the app, as the hiring manager: Settings › Calendar › **Connect Google Calendar**, then set working hours.
8. Test event under `calendar.events.owned`: book one test interview with an outside Gmail address as the candidate and Google Meet. Booking arrives with story 2, so this step is run on the preview as soon as story 2 is there, and story 2's person check repeats it. The event must show the outside attendee and a Meet link. If Google refuses attendees or Meet, tell HQ: the builder changes `GOOGLE_SCOPES` to `calendar.events` (one constant), the consent screen gains that scope, and the hiring manager reconnects once.

## References

- parent — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md`, Requirements story 1, Person steps, Decisions
- research — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md`, Update (Scopes, Tokens, G1–G6)
- design — `docs/brand/DESIGN.md`
- Google — https://developers.google.com/identity/protocols/oauth2/web-server (code flow, PKCE, offline access)

## Notes

- Risk high: a leaked or plain-text refresh token gives access to the hiring manager's calendar. Check beyond the criteria: the e2e greps the whole server log and every audit row for the fake token after a full connect, use and disconnect.
- Decision (Sofia, 2026-12-16, builder may change with a note): both tables go in `src/hiring/schema.ts`, beside the interview tables of story 2.
- Code fact: `src/hiring/new-hire-details-seal.ts` already seals with AES-256-GCM (`IV || ciphertext+tag`, additional data). The secret box follows the same layout, with a raw 32-byte key instead of HKDF from `FILE_LINK_SECRET`.
- Code fact: e2e already uses fake switches (`EMAIL_TRANSPORT=capture`, `AI_DRAFT_TRANSPORT=fake` in `playwright.config.ts`); the Google fake follows that pattern. Deviation: this story edits `playwright.config.ts`, which the epic's file table leaves out.
- Code fact: better-auth's session cookie is `SameSite=Lax`, so the session reaches the cross-site callback GET.
- Assumption: the cookie is signed with `FILE_LINK_SECRET` under its own message prefix, as `src/core/job-token.ts` does.
- Assumption: the `id_token` is read without checking its signature, because it comes straight from Google's token endpoint over TLS (Google's web-server guide allows this).
- Assumption: `calendar_connection` and `scheduling_settings` are not in the whole-system export (`src/records/system-export.ts` lists its tables and leaves out secrets).
- Assumption: G4's row lock is needed only when Google returns a new refresh token; Google normally keeps the same one, so ordinary refreshes take no lock.
- Decision (Sofia, 2026-12-16): Person step 8 (the test event) needs booking, which story 2 builds. It stays listed here, as the epic places it, and runs on the preview once story 2 is there. Nothing in story 1 waits on it.
- Assumption: the fake's state lives in a file so the e2e server and the test process share it, as the email capture file does.
