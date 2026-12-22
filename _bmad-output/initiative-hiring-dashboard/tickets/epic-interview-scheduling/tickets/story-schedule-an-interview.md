---
id: 2
type: story
title: "Schedule an interview from suggested times"
parent: epic-interview-scheduling
covers: [E14-REQ-10, E14-REQ-11, E14-REQ-12, E14-REQ-13, E14-REQ-14, E14-REQ-15, E14-REQ-16, E14-REQ-17, E14-REQ-18, E14-REQ-19]
okrs: [OKR-1]
invariants: [INV-1, INV-5, INV-7, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: true
risk: high
---

# Schedule an interview from suggested times

## Description

From a candidate's profile, the hiring manager sees suggested open times from their own Google Calendar and books one with a click. The event lands on their calendar with a Meet link, and Google invites the candidate and the staff interviewers. The app also sends the candidate a short "Your interview is booked" email, recorded in Messages, which counts as contact. When the calendar is not connected, or Google fails, the same booking goes out as emailed `.ics` invites, one per person. The profile lists the application's interviews.

**Data:** `0045_interview_kind.sql` (the `interview` enum value, alone, as `0037_welcome_kind.sql`), then `0046_interview.sql` (`interview`, `interview_interviewer`). **Size:** L. **After:** story 1.
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 2, D14-2, D14-3, D14-8, D14-9, D14-11; [research](../research-interview-scheduling.md) §3 (RFC 5546, Resend attachments), Update (Meet links, quotas), G2, G3, G6. **Design:** no UX companion; follow `docs/brand/DESIGN.md` (Dialog, Card, Menu, Input, Chip) and the profile's existing dialogs.
**Person:** a DMARC record on the sending domain, and one real booking with an outside Gmail address (see Person check).

## Requirements

- **Message kind (`0045_interview_kind.sql`).**
  - The file shall hold only `ALTER TYPE "public"."message_kind" ADD VALUE 'interview';` with the comment used in 0037.
  - `src/comms/model.ts` shall list `interview` in `messageKinds`, `systemMessageKinds` and `contactMessageKinds`, label "Interview".
  - The `contactMessageKinds` comment shall say `interview` counts as contact (INV-5). `src/comms/schema.ts` follows `messageKinds`.
- **Data model (`0046_interview.sql`).** In `src/hiring/schema.ts`. Applicant data: purged with the application, exported with the candidate.
  - `interview`:
    - `id` uuid primary key (v7, made in the app);
    - `application_id` uuid not null → `application.id`;
    - `title` text not null, 1–120 characters;
    - `status` text not null, check in (`scheduled`, `offered`, `cancelled`); `offered` is used from story 5;
    - `starts_at` timestamptz null; check `status <> 'scheduled' or starts_at is not null`;
    - `length_minutes` integer not null, check 1–1440 (the dialog allows 15–240; a move in Google may differ);
    - `place_kind` text not null, check in (`meet`, `in_person`, `phone`, `video`);
    - `place` text null, at most 500 characters; check `place_kind = 'meet' or place is not null`;
    - `meet_url` text null (an `https://meet.google.com/` link from Google);
    - `note` text null, at most 1,000 characters (the note to the candidate);
    - `via` text null, check in (`google`, `ics`); check `status <> 'scheduled' or via is not null`;
    - `google_event_id` text null; check `via = 'google' or google_event_id is null`;
    - `ical_uid` text null (`interview-<id>@<host>` for `ics`; the event's `iCalUID` for `google`);
    - `sequence` integer not null default 0, check ≥ 0 (ours for `ics`; Google's last seen for `google`);
    - `scheduled_by` uuid not null → `user.id` (who pressed Book; Reply-To);
    - `calendar_owner_id` uuid null → `user.id` (the connected user, for `google`);
    - `cancelled_at` timestamptz, `cancelled_by` uuid → `user.id` (null when cancelled in Google), `cancel_note` text (at most 1,000); check `(status = 'cancelled') = (cancelled_at is not null)`;
    - `google_change` text null, check in (`moved`, `cancelled`); `google_change_at` timestamptz; `google_change_dismissed_at` timestamptz; `google_checked_at` timestamptz (used by stories 3 and 4);
    - `created_at`, `updated_at` timestamptz not null default now;
    - indexes on (`application_id`, `starts_at`), on `starts_at` where `status = 'scheduled'`, and on `starts_at` where `status = 'scheduled' and via = 'google'`.
  - `interview_interviewer` (staff only; no outside guests):
    - `interview_id` uuid not null → `interview.id`;
    - `user_id` uuid not null → `user.id`;
    - `created_at` timestamptz not null default now;
    - primary key (`interview_id`, `user_id`); index on `user_id`.
- **E14-REQ-10 — Entry point.**
  - The profile header shall show "Schedule interview" on laptop to users with `message.send`, for an unarchived application with no outcome.
  - The More menu shall show "Schedule interview" on phone under the same rule.
  - `profile-dialogs.ts` shall add `"schedule-interview"` to `ProfileDialog`.
- **E14-REQ-11 — Dialog fields.**
  - The dialog shall prefill Title with the application's current stage name.
  - The dialog shall prefill Length from `scheduling_settings` and accept 15–240 minutes.
  - WHILE the calendar is `connected`, the dialog shall offer Where: Google Meet (default), In person, Phone.
  - WHILE the calendar is not `connected`, the dialog shall offer Where: In person (default), Phone, Video link.
  - The dialog shall prefill In person with the church address from `src/core/church.ts`, when that address is set.
  - IF a Video link is not an `https` URL, THEN the server shall refuse it with a field message.
  - The dialog shall list active staff users as interviewers.
  - The dialog shall always include the calendar owner (connected) or the scheduler (not connected), checked and not removable.
  - WHILE the calendar is `connected`, the dialog shall show "Only <owner first name>'s calendar is checked" under Interviewers.
  - The dialog shall accept an optional note to the candidate of at most 1,000 characters.
  - IF the candidate has no email address, THEN the dialog shall say so and offer no Book.
- **E14-REQ-12 — Suggested times (`src/hiring/slots.ts`, new, pure).**
  - `suggestSlots(input)` shall take now, busy blocks, the settings, the length and the zone `America/Chicago`, and return free starts grouped by church day.
  - A start shall be on a slot-step boundary counted from local midnight.
  - A start shall be at or after now plus the minimum notice.
  - A start and its end shall lie inside that weekday's working hours, in local wall-clock time.
  - IF a busy block overlaps the span from start minus buffer to end plus buffer, THEN that start shall not be returned.
  - The window shall run from local today to local today plus `lookahead_days`.
  - WHILE the calendar is `connected`, the dialog shall read free/busy for that window when it opens.
  - The dialog shall show the first 3 starts of each day, grouped by day, with "Show more" revealing the rest of that day.
  - The dialog shall label times "Central Time".
  - IF free/busy fails, THEN the dialog shall show "Couldn't read your calendar" and keep "Pick another time".
- **E14-REQ-13 — Pick another time.**
  - "Pick another time" shall accept any future date and a start in 15-minute steps.
  - WHEN the calendar is `connected` and the chosen span overlaps a busy block, the dialog shall warn "You're busy then".
  - The dialog shall still allow Book after that warning.
  - IF the start is in the past, THEN the server shall refuse with a field message.
- **E14-REQ-14 — Book, Google path.**
  - The server shall take a transaction advisory lock per interviewer user id, in id order (`interview-schedule:<user id>`).
  - The server shall re-read free/busy for the chosen span.
  - IF a suggested time is now busy, THEN the dialog shall show "You're busy then" with Book anyway and fresh suggestions.
  - The server shall POST `calendars/primary/events?conferenceDataVersion=1&sendUpdates=all`.
  - The event `id` shall be the interview id without dashes, so a retried insert cannot make a second event.
  - The event `summary` shall be "<Title>: <Candidate name> (<Role title>)".
  - The event `description` shall hold the role, the note and `BETTER_AUTH_URL/my`, with no token.
  - The event `attendees` shall be the candidate's email and each interviewer's email except the calendar owner's.
  - WHEN Where is Google Meet, the event shall carry `conferenceData.createRequest` with `requestId` = interview id and type `hangoutsMeet`.
  - WHEN Where is not Meet, the event `location` shall hold the place.
  - WHILE the Meet status is `pending`, the server shall re-read with `events.get` every 2 seconds, up to 10 seconds.
  - The server shall save the interview `scheduled`, `via = google`, with event id, `iCalUID`, `sequence`, Meet URL and `calendar_owner_id`.
  - The server shall queue the candidate's `interview` email through `queueSystemMessageTx` in the same transaction, with no attachment.
  - The candidate email subject shall be "Your interview is booked".
  - The candidate email body shall give the time in church time with zone, the place or Meet link, the interviewers' names and the note.
  - The candidate email body shall say "You'll also get a calendar invite from <calendar owner's Google email>".
  - The server shall email no staff member on this path; Google invites them.
  - IF the save fails after the event was made, THEN the server shall delete the event with `sendUpdates=none`.
- **E14-REQ-15 — Google fails.**
  - IF the insert fails with `unavailable` after retries, THEN the dialog shall say "Google Calendar didn't respond".
  - The dialog shall then offer "Try again" and "Send email invites instead".
  - IF the insert fails with `invalid_grant`, THEN the dialog shall say the calendar needs reconnecting and offer "Send email invites instead".
- **E14-REQ-16 — Book, `.ics` path (`src/comms/ics.ts`, new, pure).**
  - The server shall save the interview `scheduled`, `via = ics`, `ical_uid` `interview-<id>@<host of BETTER_AUTH_URL>`, `sequence` 0.
  - The server shall queue the candidate's `interview` email with one `invite.ics`, content type `text/calendar; method=REQUEST`.
  - WHEN the transaction commits, the server shall email each staff interviewer with their own `invite.ics`.
  - The builder shall emit `METHOD`, one `VEVENT`, `UID`, `SEQUENCE`, `DTSTAMP`, `DTSTART`, `DTEND`, `SUMMARY`, `LOCATION` and `DESCRIPTION`.
  - The builder shall write times in UTC (`YYYYMMDDTHHMMSSZ`).
  - The builder shall set `ORGANIZER` to the `EMAIL_FROM` address.
  - Each file shall list exactly one `ATTENDEE`: its recipient.
  - The builder shall escape backslash, semicolon, comma and newline in text values.
  - The builder shall fold lines longer than 75 octets and end lines with CRLF.
  - The builder shall accept `method` `REQUEST` or `CANCEL` (CANCEL adds `STATUS:CANCELLED`; used by story 3).
  - Every `.ics` email shall set Reply-To to the scheduler's email.
  - The staff email subject shall be "Interview: <Candidate> for <Role>", with the time, the place and the profile link.
- **E14-REQ-17 — Attachments and Reply-To.**
  - `sendEmail` shall accept `attachments` (`filename`, `content`, `contentType`) and pass them to Resend.
  - The capture transport shall write each attachment's filename, content type and content into the JSON line.
  - `queueSystemMessageTx` shall accept optional `replyTo` and `attachments`, send them, and never store the attachments.
  - `listMessagesTx` shall mark an `interview` message neither retryable nor resendable.
- **E14-REQ-18 — Interviews card.**
  - The profile's Overview tab shall show an Interviews card to users with `candidate.view` when the application has interviews.
  - Each row shall show title, when (church time), where (with the Meet link), who (names) and status.
  - Each row shall show a chip "Google Calendar" (`via = google`) or "Email invite" (`via = ics`).
  - The card shall show status Held for a Scheduled interview whose end is past.
  - WHEN no calendar is connected, a `via = google` row shall show "Calendar disconnected: changes won't reach Google".
- **E14-REQ-19 — Export, purge, audit.**
  - `src/records/candidate-export.ts` shall include each application's interviews with their interviewer names.
  - `src/hiring/purge.ts` shall delete `interview_interviewer`, then `interview`, before the application; `PURGE_HANDLED_TABLES` lists both.
  - The purge and delete-candidate paths shall return the event ids of `via = google` interviews that start in the future.
  - WHEN the purge commits and a calendar is `connected`, the server shall delete each returned event with `sendUpdates=none` (changed 2026-12-22 by the hiring manager: deleting and purging are silent).
  - IF that delete fails, THEN the server shall log `interview.google_delete_failed` with the error kind only.
  - The server shall record `interview.scheduled` with interview id, application id, `via`, place kind and interviewer count.
  - The server shall record `interview.invites_sent` (`.ics` path) with sent and failed counts.
  - No audit detail or log line shall hold an email address, a name, a note, an email body or a token.

## Invariants & Boundaries

- INV-1 — shared by choice: the Google event and each `.ics` hold only the candidate's name, the role, time, place and note; the `/my` URL has no token.
- INV-5 — nobody left hanging: a Sent `interview` message counts as contact (OKR-1).
- INV-7 — church owns the data: interviews and interviewers are in the candidate export.
- INV-8 — applicant sees own only: each `.ics` lists only its recipient; the candidate sees no staff email address.
- INV-9 — every access recorded: schedule and send audited, ids and counts only.
- Never: nothing is booked or sent because a stage changed. A person presses Book.
- No outside guests, no other calendar read, no tentative holds, no reminder emails (epic Cut table).
- No new history kind: the candidate's email shows in history as `message_sent`.

### Files this story owns

- `db/migrations/0045_interview_kind.sql`, `db/migrations/0046_interview.sql` + meta
- `src/hiring/schema.ts` (`interview`, `interview_interviewer`)
- `src/comms/model.ts`, `src/comms/schema.ts`, `src/comms/messages.ts` (`queueSystemMessageTx` options; no retry for `interview`)
- `src/platform/email.ts` (attachments)
- `src/platform/google-calendar.ts` (`insertEvent`, `getEvent`, `deleteEvent`, fake support: append)
- `src/comms/ics.ts`, `src/comms/interview-emails.ts`, `src/hiring/slots.ts`, `src/hiring/interviews.ts`, `src/access/interviews.ts` (new)
- `src/hiring/purge.ts`, `src/access/purge.ts`, `src/hiring/archive.ts` (`deletePersonTx` returns event ids), `src/access/candidates.ts` (delete after commit)
- `src/records/candidate-export.ts`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/interviews-card.tsx`, `schedule-interview-dialog.tsx` (new); `page.tsx`, `profile-header.tsx`, `more-menu.tsx`, `profile-dialogs.ts` (entry points only)
- `tests/integration/slots.test.ts`, `ics.test.ts`, `interviews.test.ts` (new); additions to `email-adapter.test.ts`, `purge.test.ts`, `delete-candidate.test.ts`, `candidate-export.test.ts`; `tests/e2e/interviews.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-10 | Hiring manager, interviewer, decided application, archived application | Button only for the hiring manager on an open, unarchived one; in More menu at 390px | e2e |
| E14-REQ-11 | Connected vs not connected | Meet default when connected; Video link only when not; owner checked and locked | e2e |
| E14-REQ-11 | Video link `http://x`; note of 1,001 characters | Field errors; nothing saved | integration |
| Slots basic | Mon 09:00–17:00, length 60, buffer 15, step 30, notice 0, busy 10:00–11:00, now Sun noon | Monday starts 11:30, 12:00, …, 16:00; none from 09:00 to 11:00 (buffer); none at 16:30 (ends after 17:00) | integration (pure) |
| Slots notice | Notice 24h, now Mon 10:00 | Nothing before Tue 10:00 | integration (pure) |
| Slots DST spring | Sun hours 13:00–15:00 on 2027-03-14 | Starts 13:00 and 14:00 Central = 18:00Z and 19:00Z | integration (pure) |
| Slots DST fall | Sun hours 13:00–15:00 on 2027-11-07 | 13:00 Central = 19:00Z | integration (pure) |
| Slots buffer | Step 60, length 60, buffer 15, busy 08:30–09:50 | 09:00 and 10:00 refused (buffer reaches 09:45); first start 11:00 | integration (pure) |
| E14-REQ-13 | Pick another time over a busy block | "You're busy then"; Book still works | e2e |
| E14-REQ-14 Meet | Fake returns `pending` twice then `success` | Interview saved with the Meet URL; 3 `events.get` calls or fewer | integration |
| E14-REQ-14 Meet slow | Fake stays `pending` past 10 seconds | Saved without Meet URL; card shows "Meet link coming" | integration |
| sendUpdates=all | Book, Google path | Fake log: POST events with `sendUpdates=all`, `conferenceDataVersion=1`, id = interview id hex, attendees = candidate + non-owner staff | integration |
| E14-REQ-14 email | Book, Google path | One `interview` message, no attachment, text names the owner's Google email; no staff email captured | integration |
| INV-1 event | Event body in fake log | Description has role, note, `/my` with no `/my/open/`; no other applicant data | integration |
| E14-REQ-15 | Candidate email contains `gcal-fail` | "Google Calendar didn't respond"; nothing saved; Send email invites instead books `via = ics` | e2e |
| E14-REQ-15 save fails | Make the save fail after insert | Fake log shows the event deleted with `sendUpdates=none` | integration |
| .ics fallback | Not connected, 2 staff | Candidate message with `invite.ics` `method=REQUEST`; 2 staff emails, each its own file | integration |
| .ics UID/SEQUENCE | Any `.ics` | `UID:interview-<id>@<host>` in all 3; `SEQUENCE:0`; times end in `Z` | integration (pure + captured) |
| .ics ATTENDEE | Each captured file | Exactly one `ATTENDEE`, its recipient; no other address anywhere in the file | integration + e2e |
| .ics format | Title with `;`, `,`, newline; 200-character description | Escaped; no line over 75 octets; CRLF | integration (pure) |
| E14-REQ-17 | Capture with one attachment | JSON line has filename, content type and content | integration |
| INV-5 contact | Candidate message settles Sent | Last contact is now; No reply flag gone | integration |
| Retry | Candidate message Failed | Messages card shows Failed with no Retry or Resend | integration |
| E14-REQ-18 | Interview ended an hour ago; disconnected after a Google booking | Held; "Calendar disconnected" note; interviewer sees the card | e2e |
| Purge deletes future Google event | Purge an application with a future and a past Google interview | Rows gone; fake log has one DELETE, for the future event, `sendUpdates=none` | integration |
| Delete candidate | Delete a candidate with a future Google interview | Same DELETE after commit | integration |
| Export | Export the candidate | `interviews` with title, times, place, `via`, interviewer names; no event id needed | integration |
| E14-REQ-19 audit | Book both paths | `interview.scheduled`, `interview.invites_sent`; no `@` in any detail | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, connected, the hiring manager books a suggested time with Meet and sees the event on their Google Calendar with a Meet link and the candidate as a guest.

### Person check

1. In Resend's domain page, check the sending domain has a DMARC record; if not, add `v=DMARC1; p=none; rua=mailto:<church address>` (for the `.ics` fallback; Gmail hides RSVP buttons without it).
2. Check `EMAIL_FROM` is a real mailbox, or forwards to the hiring manager.
3. On the preview, connected, book a test interview with an outside Gmail address as the candidate, Google Meet and one staff interviewer. Check: the event is on the hiring manager's calendar with a Meet link; the Gmail inbox gets Google's invite and the app's "Your interview is booked"; the staff member gets Google's invite. This also completes story 1's step 8 (the `calendar.events.owned` test; fall back to `calendar.events` if Google refuses).
4. Disconnect (or use a preview with no Google secrets) and book again: the Gmail inbox gets one email with an `.ics` that adds to the calendar at the right time.

## References

- parent — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md`, Requirements story 2, Decisions D14-2, D14-3, D14-8, D14-9
- research — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md`, §3 and Update (Meet links and quotas)
- design — `docs/brand/DESIGN.md`
- Google — https://developers.google.com/workspace/calendar/api/guides/create-events (conferenceData, sendUpdates)

## Notes

- Risk high: it sends invites to people outside the app and writes to the hiring manager's real calendar. Check beyond the criteria: the e2e reads every captured `.ics` and the fake's event bodies and asserts no address but the intended recipients, and no `/my/open/` token, appears.
- Deviation (code over epic): the export is built in `src/records/candidate-export.ts` (`candidateRecordTx`), as D14-11 says.
- Deviation (code over epic): `queueSystemMessageTx` only takes a system actor, sets Reply-To from `EMAIL_REPLY_TO` and sends no attachments. This story adds optional `replyTo` and `attachments` in `src/comms/messages.ts` and keeps the system actor, as `sendWelcome` does for a person-pressed send.
- Deviation (code over epic): `queueSystemMessageTx` sends only to the application's own person. Staff `.ics` emails go through `sendEmail` directly and are not rows in Messages.
- Deviation (code over epic): purge runs in `purgeApplicationTx` (daily purge, `src/access/purge.ts`) and in `deletePersonTx` (`src/hiring/archive.ts`, delete candidate). Google calls can't run inside those transactions, so both return the event ids and the access layer deletes after commit, as stored files are. This story owns those four files; the epic lists only `src/hiring/purge.ts`.
- Deviation (code over epic): the dialog is opened by name through `profile-dialogs.ts`.
- Code fact: `src/core/church.ts` is created by Epic 12 story 3. If it is missing or its address is empty, In person starts empty.
- Assumption: the advisory lock is held while Google is called, inside one transaction, so a pick (story 5) and a Book cannot both take the same time. At 2–3 hires a year the wait is harmless.
- Assumption: a suggested time that became busy before Book is shown as busy with "Book anyway", the same as E14-REQ-13.
- Assumption: when Meet is still pending after 10 seconds, the interview is saved without the link; story 3's sync fills it in, and the card shows "Meet link coming".
- Assumption: the candidate email links to `BETTER_AUTH_URL/my` with no token, like the event; a candidate without the cookie uses "Email me my link".
- Assumption: no `interview` message is retried or resent from its row, whichever path, because the `.ics` is not stored. The hiring manager uses story 3's Change with "Let everyone know".
- Assumption: a staff `.ics` send failure is logged (`interview.invite_failed`, interview id only) and counted in `interview.invites_sent`; it is not shown on the card.
