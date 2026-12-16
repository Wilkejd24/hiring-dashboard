---
id: 1
type: story
title: "Schedule an interview"
parent: epic-interview-scheduling
covers: [E14-REQ-01, E14-REQ-02, E14-REQ-03, E14-REQ-04, E14-REQ-05, E14-REQ-06, E14-REQ-07, E14-REQ-08, E14-REQ-09]
okrs: [OKR-1]
invariants: [INV-1, INV-5, INV-7, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [epic-website-and-job-boards]
refined: false
hitl: true
risk: high
---

# Schedule an interview

## Description

The hiring manager schedules an interview from the candidate's profile in under a minute. The candidate, each staff interviewer and each outside guest get their own email with an `.ics` invite that drops into any calendar. The candidate's email is recorded in Messages and counts as contact. The profile lists the application's interviews.

This story proves the riskiest path: the `.ics` file, attachments through Resend, and one email per recipient with no addresses leaked.

**Data:** 2 migrations, numbers assigned by BMad HQ (the `interview` enum value alone first, as in `0037_welcome_kind.sql`; then `interview` and `interview_guest`). **Size:** L. **After:** Epic 13 (website and job boards).
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 1, decisions D14-1..7; [research](../research-interview-scheduling.md) §3, S1, S2, S5. **Design:** no UX companion for this epic; follow `docs/brand/DESIGN.md` Dialog, Card, Menu, Input and the profile's existing dialogs.
**Person:** before go-live, checks the DMARC record and the From mailbox, and opens a test invite in Gmail, Outlook and an iPhone (see Person check).

## Requirements

- **Data model (migration 2).** In `src/hiring/schema.ts`. Applicant data: purged with the application, exported with the candidate.
  - `interview`:
    - `id` uuid primary key (v7, made in the app);
    - `application_id` uuid not null → `application.id`;
    - `title` text not null, 1–120 characters;
    - `status` text not null, check in (`scheduled`, `offered`, `cancelled`); `offered` is used from story 4;
    - `starts_at` timestamptz, null only while `offered`; check `status <> 'scheduled' or starts_at is not null`;
    - `length_minutes` integer not null, check 15–240;
    - `place_kind` text not null, check in (`in_person`, `video`, `phone`);
    - `place` text not null, 1–500 characters (address, `https` link, or phone details);
    - `note` text null, at most 1,000 characters (the note to the candidate);
    - `sequence` integer not null default 0, check ≥ 0;
    - `scheduled_by` uuid not null → `user.id` (Reply-To; always an interviewer);
    - `cancelled_at` timestamptz, `cancelled_by` uuid → `user.id`, `cancel_note` text (at most 1,000), used by story 2; check `(status = 'cancelled') = (cancelled_at is not null)`;
    - `created_at`, `updated_at` timestamptz not null default now;
    - indexes on (`application_id`, `starts_at`) and on `starts_at` where `status = 'scheduled'`.
  - `interview_guest` (everyone on the invite except the candidate):
    - `id` uuid primary key;
    - `interview_id` uuid not null → `interview.id`;
    - `user_id` uuid null → `user.id` (a staff interviewer);
    - `name` text null (1–120), `email` text null (at most 254) for an outside guest;
    - `created_at` timestamptz not null default now;
    - check `(user_id is null) <> (email is null)`, and `email is null or name is not null`;
    - unique (`interview_id`, `user_id`) where `user_id` is not null; unique (`interview_id`, lower(`email`)) where `email` is not null.
- **Message kind (migration 1).**
  - The migration file holds only `ALTER TYPE "public"."message_kind" ADD VALUE 'interview';`, with the same comment as 0037.
  - `src/comms/model.ts` lists `interview` in `messageKinds`, `systemMessageKinds` and `contactMessageKinds`, with the label "Interview".
  - The `contactMessageKinds` comment says `interview` counts as contact (INV-5). `src/comms/schema.ts` follows `messageKinds`.
- **E14-REQ-01**
  - The profile header shall show "Schedule interview" on laptop to users with `message.send`, for an unarchived application with no outcome.
  - The More menu shall show "Schedule interview" on phone under the same rule.
- **E14-REQ-02**
  - The schedule dialog shall prefill Title with the application's current stage name.
  - The dialog shall offer start times in 15-minute steps, labelled "Central Time".
  - The dialog shall offer Length 30, 45, 60 or 90 minutes, or a custom 15–240.
  - The dialog shall prefill an In person place with the church address from `src/core/church.ts`, when that address is set.
  - The dialog shall accept a Video place only as an `https` URL.
  - The dialog shall show a "Create a Google Meet" link to `https://meet.new` (new tab) and the hint "Copy the meeting link and paste it here".
  - The dialog shall list active staff users as interviewers, with the scheduler checked and not removable.
  - The dialog shall accept up to 10 guests, each with a name and a valid email.
  - The dialog shall accept an optional note of at most 1,000 characters.
  - The dialog shall show a preview of the candidate's email before Send.
  - IF the start time is in the past, THEN the server shall refuse the send with a field message.
- **E14-REQ-03**
  - WHEN a chosen staff interviewer has a Scheduled interview overlapping the new one, the dialog shall show "<Name> has another interview at that time".
  - The dialog shall still allow Send after that warning.
- **E14-REQ-04**
  - WHEN the scheduler presses Send, the server shall save the interview as `scheduled` with `sequence` 0.
  - WHEN the interview is saved, the server shall queue the candidate's email as a message of kind `interview` through `queueSystemMessageTx` in the same transaction.
  - The candidate's message shall skip the undo hold (recorded as Sending, as other system kinds are).
  - WHEN the transaction commits, the server shall send one email to each staff interviewer and each guest.
  - Every email shall carry one `.ics` attachment `invite.ics` with content type `text/calendar; method=REQUEST`.
  - IF the candidate has no email address, THEN the server shall refuse the send and save nothing.
- **`queueSystemMessageTx` change.**
  - `queueSystemMessageTx` shall accept an optional `replyTo` address and optional `attachments`.
  - `queueSystemMessageTx` shall pass the attachments to the email and never store them.
  - `listMessagesTx` shall mark an `interview` message not retryable and not resendable, as for a redacted message.
- **E14-REQ-05** — new `src/comms/ics.ts`, pure, no database:
  - The builder shall emit `METHOD`, one `VEVENT`, `UID` `interview-<id>@<host of BETTER_AUTH_URL>`, `SEQUENCE`, `DTSTAMP`, `DTSTART`, `DTEND`, `SUMMARY`, `LOCATION` and `DESCRIPTION`.
  - The builder shall write `DTSTART`, `DTEND` and `DTSTAMP` in UTC (`YYYYMMDDTHHMMSSZ`).
  - The builder shall set `ORGANIZER` to the `EMAIL_FROM` address.
  - The builder shall list exactly one `ATTENDEE`: the recipient of that file.
  - The builder shall escape backslash, semicolon, comma and newline in text values.
  - The builder shall fold lines longer than 75 octets and end lines with CRLF.
  - The builder shall accept `method` `REQUEST` or `CANCEL` (CANCEL is used by story 2).
- **E14-REQ-06** — new `src/comms/interview-emails.ts`, pure:
  - The candidate's subject shall be "Interview for <Role> at Christ Community Church".
  - The candidate's body shall give the time in church time with its zone, and the place.
  - The candidate's body shall give the interviewers' names, the note, and "Can't make it? Reply to this email."
  - The candidate's email shall have Reply-To set to the scheduler's email.
  - The staff subject shall be "Interview: <Candidate> for <Role>".
  - The staff body shall give the time, the place and a link to the profile.
  - The guest email shall use the staff subject and body without the profile link.
  - The guest email shall name only the candidate and the role, with no other applicant data.
- **E14-REQ-07**
  - The profile's Overview tab shall show an Interviews card to users with `candidate.view` when the application has interviews.
  - Each row shall show the title, when (church time), where, who (names) and the status.
  - The card shall show status Held for a Scheduled interview whose end is past.
- **E14-REQ-08**
  - `sendEmail` shall accept `attachments` (`filename`, `content`, `contentType`) and pass them to Resend.
  - The capture transport shall write each attachment's filename, content type and content into the JSON line.
- **E14-REQ-09**
  - The server shall record `interview.scheduled` with the interview id, application id, guest count and staff count.
  - The server shall record `interview.invites_sent` with sent and failed counts after the sends.
  - No audit event or log line shall hold an email address, a name, a note or an email body.
  - `src/hiring/purge.ts` shall delete `interview_guest` rows, then `interview` rows, before the application; `PURGE_HANDLED_TABLES` lists both.
  - `src/records/candidate-export.ts` shall include each application's interviews with their guests.

## Invariants & Boundaries

- INV-1 — shared by choice: a guest email holds no link and no applicant data beyond name and role.
- INV-5 — nobody left hanging: a Sent `interview` message counts as contact.
- INV-7 — church owns the data: interviews and guests are in the candidate export.
- INV-8 — applicant sees own only: the candidate's `.ics` never lists another person.
- INV-9 — every access recorded: schedule and send are audited, ids and counts only.
- Never: no email goes out without a person pressing Send. Nothing is scheduled on a stage change.
- No Google API, no free/busy, no reminders, no editable interview template (epic Cut table).
- No new history kind: the candidate's email shows in history as `message_sent`.

### Files this story owns

- `db/migrations/<n>_interview_kind.sql`, `db/migrations/<n+1>_interview.sql` + meta (numbers from BMad HQ)
- `src/hiring/schema.ts` (`interview`, `interview_guest`)
- `src/comms/model.ts`, `src/comms/schema.ts`, `src/comms/messages.ts` (`queueSystemMessageTx` options; no retry for `interview`)
- `src/comms/ics.ts` (new), `src/comms/interview-emails.ts` (new)
- `src/platform/email.ts` (attachments)
- `src/hiring/interviews.ts` (new), `src/access/interviews.ts` (new)
- `src/hiring/purge.ts`, `src/records/candidate-export.ts`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/interviews-card.tsx` (new), `schedule-interview-dialog.tsx` (new); `page.tsx`, `profile-header.tsx`, `more-menu.tsx`, `profile-dialogs.ts` (entry points only)
- `tests/integration/ics.test.ts`, `tests/integration/interviews.test.ts` (new); additions to `email-adapter.test.ts`, `purge.test.ts`, `candidate-export.test.ts`; `tests/e2e/interviews.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-01 | Hiring manager, interviewer, decided application, archived application | Button only for the hiring manager on an open, unarchived one; in More menu at 390px | e2e |
| E14-REQ-02 | Video place `http://x` | Field error; nothing saved | integration |
| E14-REQ-02 | Start time yesterday | Field error; nothing saved | integration |
| E14-REQ-02 | 11 guests; guest with bad email | Refused with field messages | integration |
| E14-REQ-03 | Interviewer already on a 10:00–11:00 interview; new one 10:30 | Warning names them; Send still works | integration + e2e |
| E14-REQ-04 | Send with 1 staff + 1 guest | One `interview` message (Sending, no `send_after`); 3 captured emails, each with `invite.ics` `method=REQUEST` | integration |
| E14-REQ-04 | Candidate has no email | Refused; no interview row | integration |
| .ics UID | Any invite | `UID:interview-<id>@<host>`; same in all 3 files | unit |
| .ics ATTENDEE | Candidate, staff, guest files | Each has exactly one `ATTENDEE`, its own address; the candidate's has no guest address | unit + integration |
| .ics format | Title with `;`, `,`, newline; 200-character description | Escaped; no line over 75 octets; CRLF endings; `SEQUENCE:0`; times end in `Z` | unit |
| .ics DST | Interview at 10:00 Central on a January and a July date | `DTSTART` 16:00Z and 15:00Z | unit |
| E14-REQ-06 | Guest email | Subject and body have candidate name and role; no URL; no applicant email | unit |
| E14-REQ-06 | Candidate email | Subject as specified; Reply-To is the scheduler | integration |
| INV-5 contact | Candidate message settles Sent | Last contact is now; No reply flag gone | integration |
| Retry | Candidate message Failed | Messages card shows Failed with no Retry | integration |
| E14-REQ-07 | Interview ended an hour ago | Card shows Held; interviewer sees the card, no actions | e2e |
| E14-REQ-08 | Capture transport with one attachment | JSON line has filename, content type and content | integration |
| E14-REQ-09 audit | Schedule and send | `interview.scheduled`, `interview.invites_sent` with ids and counts; no `@` in any detail | integration |
| E14-REQ-09 purge | Purge an application with an interview and a guest | Both tables empty for it; guard test passes | integration |
| E14-REQ-09 export | Export the candidate | `interviews` with title, times, place, guests | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

### Person check

1. In Resend's domain page, check the sending domain has a DMARC record; if not, add `v=DMARC1; p=none; rua=mailto:<church address>`.
2. Check `EMAIL_FROM` is a real mailbox, or forwards to the hiring manager (RSVP replies go there).
3. On the preview, schedule a test interview to yourself as candidate, staff and guest. Open the invites in Gmail, Outlook (if a committee member uses it) and an iPhone. Each adds to the calendar at the right time.

## Notes

- Risk high: it emails people outside the app and a wrong `ATTENDEE` would leak addresses. Check beyond the criteria: the e2e reads every captured `.ics` and asserts no address other than its recipient appears anywhere in the file.
- Deviation (code over epic): the export is built in `src/records/candidate-export.ts` (`candidateRecordTx`), not `src/access/exports.ts`. This story owns that file instead.
- Deviation (code over epic): `queueSystemMessageTx` only takes a system actor, sets Reply-To to `EMAIL_REPLY_TO` and sends no attachments. This story adds optional `replyTo` and `attachments` in `src/comms/messages.ts`, which the epic's file table does not list. It keeps the system actor, as `sendWelcome` does for a person-pressed send.
- Deviation (code over epic): the dialogs are opened by name through `profile-dialogs.ts`; this story adds the name there.
- `src/core/church.ts` does not exist in the code today; Epic 12 story 3 creates it. If it is missing or its address is empty, In person starts empty.
- Assumption: staff interviewers and outside guests share `interview_guest` (`user_id` or `name` + `email`). The epic names the table but not its columns.
- Assumption: a Failed candidate invite is not retried from the row, because the `.ics` is not stored. The hiring manager resends through story 2's Change with "Let everyone know".
- Assumption: a staff or guest send failure is logged (`interview.invite_failed`, interview id and recipient kind only) and counted in `interview.invites_sent`; it is not shown on the card.
- Assumption: an interview's start must be in the future.
