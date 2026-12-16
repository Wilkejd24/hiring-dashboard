---
id: 3
type: story
title: "Reschedule, cancel, and changes made in Google"
parent: epic-interview-scheduling
covers: [E14-REQ-20, E14-REQ-21, E14-REQ-22, E14-REQ-23, E14-REQ-24]
okrs: [OKR-1]
invariants: [INV-1, INV-5, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, docs/brand/DESIGN.md]
after: [2]
refined: false
hitl: false
risk: medium
---

# Reschedule, cancel, and changes made in Google

## Description

The hiring manager moves or cancels a Scheduled interview from its card. A Google-made interview updates its Google event, and Google tells the attendees. An `.ics` interview keeps its UID, raises its SEQUENCE, and every calendar updates the same event. The candidate gets a short `interview` email either way. Moves and deletions made directly in Google Calendar come back to the app on the existing tick, every 15 minutes, without emailing anyone. An interview is never cancelled on its own.

**Data:** none (story 2's `0046` has the cancel and Google-change columns). **Size:** M. **After:** story 2. Runs beside story 4.
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 3, D14-5, D14-7, D14-10; [research](../research-interview-scheduling.md) §3 (RFC 5546 REQUEST and CANCEL), Update (cancelled events, quotas), G5.

## Requirements

- **E14-REQ-20 — Change.**
  - The card shall show "Change" and "Cancel interview" on a Scheduled, not yet ended interview to users with `message.send`.
  - Other users shall see no actions.
  - "Change" shall open story 2's dialog in edit mode with the current values, and with suggestions when connected.
  - The server shall lock the `interview` row (`for update`) and take story 2's per-interviewer advisory locks before saving.
  - WHEN a `via = google` interview's time, length, place or interviewers change, the server shall call `events.patch` with `sendUpdates=all` and `conferenceDataVersion=1`.
  - The patch shall send the full new `attendees` list, so a removed interviewer is dropped by Google.
  - WHEN the place changes to Meet, the patch shall add a `createRequest`.
  - WHEN the place changes from Meet, the patch shall clear `conferenceData`.
  - The server shall store the patched event's `sequence` and Meet URL.
  - WHEN a `via = ics` interview's time, length, place or interviewers change, the server shall add 1 to `sequence`.
  - The server shall then send each remaining person a `method=REQUEST` `.ics` with the new `sequence`.
  - The server shall send each removed interviewer a `method=CANCEL` `.ics` with the new `sequence`.
  - The server shall send each added interviewer the story 2 staff email with the current `sequence`.
  - WHEN the start or length changes, the candidate shall get an `interview` email "Your interview has moved".
  - The moved email shall show "Was: <old time>" above the new time.
  - WHEN only the place or interviewers change, the candidate's email subject shall be "Your interview details changed".
  - WHEN only the title or note changes and "Let everyone know" is unchecked, the server shall save and email nobody (Google path: `sendUpdates=none`).
  - WHEN only the title or note changes and "Let everyone know" is checked, the server shall update everyone (`sendUpdates=all`, or an `.ics` REQUEST).
  - In that case the candidate shall also get the "Your interview details changed" email.
  - The calendar owner (or the scheduler, for `ics`) shall stay on the interview and cannot be removed.
  - IF Google fails with `unavailable`, THEN the dialog shall say "Google Calendar didn't respond" with "Try again", and save nothing.
- **E14-REQ-21 — Cancel.**
  - "Cancel interview" shall ask for an optional note to the candidate of at most 1,000 characters.
  - WHEN confirmed on a `via = google` interview, the server shall call `events.delete` with `sendUpdates=all`.
  - IF that delete answers 404 or 410, THEN the server shall treat the event as already gone and continue.
  - WHEN confirmed on a `via = ics` interview, the server shall add 1 to `sequence` and send everyone a `method=CANCEL` `.ics`.
  - The server shall set `status` `cancelled`, `cancelled_at`, `cancelled_by` and `cancel_note`.
  - The candidate shall get an `interview` email "Your interview on <date> is cancelled", with the note.
  - The card shall show the interview as Cancelled with no actions.
- **E14-REQ-22 — Reconnect needed.**
  - WHILE the connection is `reconnect_needed`, Change and Cancel on a `via = google` interview shall be turned off.
  - The card shall then say "Reconnect Google Calendar to change this interview", linking to `/settings/calendar`.
  - IF a Google call in Change or Cancel gets `invalid_grant`, THEN the server shall save nothing.
  - The card shall then show the Reconnect message above.
- **E14-REQ-23 — Changes made in Google (sync).**
  - `src/core/job-token.ts` shall add job `interview_sync`.
  - `jobsForCron` in `worker.ts` shall add `{ name: "interview_sync", url: "https://scheduled.internal/internal/interview-sync" }` on the ticks that run the text sweep.
  - New `POST /internal/interview-sync` shall answer 404 without a valid `interview_sync` job token, as `/internal/message-release` does.
  - WHILE no connection is `connected`, the sync shall do nothing and answer counts of 0.
  - The sync shall read each `scheduled`, `via = google` interview whose end is in the future with `events.get`, using one access token per run.
  - IF the event's `status` is `cancelled`, or the read answers 404 or 410, THEN the sync shall set `status` `cancelled`, `cancelled_at` now, `cancelled_by` null.
  - The sync shall then set `google_change` `cancelled` and `google_change_at` now.
  - IF the event's start or end differs from the interview, THEN the sync shall store the new `starts_at` and `length_minutes`.
  - The sync shall then set `google_change` `moved`, `google_change_at` now, and clear `google_change_dismissed_at`.
  - WHEN the event's Meet link or `sequence` differ, the sync shall store them without a `google_change`.
  - The sync shall set `google_checked_at` on each interview it read.
  - The sync shall send no email.
  - IF the sync gets `invalid_grant`, THEN the sync shall stop (story 1 marks the connection `reconnect_needed`).
  - The sync shall record `interview.synced` with counts checked, moved, cancelled and failed.
- **E14-REQ-24 — Outcome prompt.**
  - WHILE a Scheduled interview has not started and its application has an outcome, the card shall show "Still scheduled · cancel?" linking to the cancel dialog.
  - The server shall not cancel or change an interview when an outcome is recorded, reopened or archived.
- **Audit (INV-9).**
  - The server shall record `interview.changed` with changed field names, added and removed counts, and whether anyone was emailed.
  - The server shall record `interview.cancelled` with ids and `via`.
  - No audit detail or log line shall hold an address, a name, note text or a token.

## Invariants & Boundaries

- INV-1 — shared by choice: updated events and `.ics` files hold only name, role, time, place and note.
- INV-5 — nobody left hanging: each moved, changed or cancelled email to the candidate is an `interview` message and counts as contact (OKR-1).
- INV-8 — applicant sees own only: every `.ics` lists only its recipient.
- INV-9 — every access recorded: change, cancel and sync audited, ids and counts only.
- D14-10: never cancelled automatically. D14-7: a change made in Google emails nobody from the app.
- Times offered interviews (story 5) are out of scope here.
- The Needs you item for a change in Google is story 4's; this story only sets the columns.

### Files this story owns

- `src/hiring/interviews.ts`, `src/access/interviews.ts` (change, cancel, sync: append, don't restructure)
- `src/comms/interview-emails.ts` (moved, details changed, cancelled wording)
- `src/platform/google-calendar.ts` (`patchEvent`; fake support for editing an event: append)
- `app/(staff)/roles/[roleId]/applications/[applicationId]/interviews-card.tsx` (Change, Cancel, prompts), `cancel-interview-dialog.tsx` (new), `schedule-interview-dialog.tsx` (edit mode)
- `app/internal/interview-sync/route.ts` (new)
- `worker.ts` (one job on the tick), `src/core/job-token.ts` (job name)
- `tests/integration/interviews-change.test.ts`, `interview-sync.test.ts` (new); cases in `ics.test.ts`, `worker-entry.test.ts`, `database-hours.test.ts`; `tests/e2e/interviews.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-20 who | Interviewer opens the card | No Change or Cancel | e2e |
| E14-REQ-20 Google move | Move 10:00 to 11:00 | Fake log: PATCH with `sendUpdates=all`, new start/end; candidate email "has moved" with "Was:" line | integration + e2e |
| E14-REQ-20 Google remove | Remove a staff interviewer | PATCH attendees without them; no app email to them | integration |
| E14-REQ-20 Meet | Change In person → Meet | PATCH has `createRequest`; Meet URL stored after `success` | integration |
| .ics move | Move a `via = ics` interview | `sequence` 1; candidate and staff each get REQUEST, same UID, `SEQUENCE:1`, one ATTENDEE each | integration |
| .ics remove | Remove a staff interviewer | They get `METHOD:CANCEL`, same UID, raised SEQUENCE | integration |
| Quiet change | Change title, box unchecked | Saved; no email; Google PATCH with `sendUpdates=none` | integration |
| Loud change | Change note, box checked | Google PATCH `sendUpdates=all` (or REQUEST to all); candidate emailed | integration |
| E14-REQ-21 Google | Cancel with a note | Fake log: DELETE `sendUpdates=all`; status cancelled; candidate email has date and note | integration + e2e |
| E14-REQ-21 gone | Event already deleted (404) | Cancel still succeeds | integration |
| .ics CANCEL | Cancel a `via = ics` interview | Everyone gets `METHOD:CANCEL`, `STATUS:CANCELLED`, raised SEQUENCE, one ATTENDEE | integration |
| E14-REQ-22 | Connection `reconnect_needed` | Google interview's Change/Cancel off with the Reconnect link; `ics` interview still changeable | e2e |
| Google sync cancelled | Fake event set to `status: cancelled`; another deleted (404) | Both `cancelled`, `cancelled_by` null, `google_change` `cancelled`; no email captured | integration |
| Google sync moved | Fake event start +2 hours | `starts_at` updated; `google_change` `moved`; no email captured | integration |
| Sync no-op | Nothing changed in Google | Only `google_checked_at` set; no `google_change` | integration |
| Sync revoked | Fake revoked | Stops; connection `reconnect_needed`; counts audited | integration |
| Sync token | Request without, or with another job's, token | 404; nothing read | integration |
| Tick | `jobsForCron("* * * * *", <a 15th minute inside the hours>)` | Includes `interview_sync`; not at 03:00 church time; not on minute 7 | integration (worker-entry) |
| E14-REQ-24 | Decline the application with an upcoming interview | Still Scheduled; card shows "Still scheduled · cancel?" | integration + e2e |
| INV-5 contact | Moved email Sent | Counts as last contact | integration |
| Concurrency | Two Change saves at once on an `ics` interview | `sequence` 1 then 2, never 1 twice | integration |
| Audit | Change, cancel, sync | Events with ids and counts; no `@` or text | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, move a Google-made interview by an hour from the app and see the event move on the hiring manager's calendar; delete another in Google Calendar and, within 15 minutes (inside 7:00–22:00 church time), see it Cancelled in Google on its card.

## References

- parent — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md`, Requirements story 3, D14-5, D14-7, D14-10
- research — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md`, §3, Update (Meet links and quotas)
- design — `docs/brand/DESIGN.md`

## Notes

- Deviation (code over epic): `email-body.ts` escapes the body and sends it as plain paragraphs, so there is no struck-through text. The moved email writes "Was: <old time>" on its own line instead.
- Deviation (code over epic): every tick job has its own job token (`src/core/job-token.ts`), so this story owns that file too.
- Code fact: the tick runs the text sweep only on every 15th minute inside `DATABASE_HOURS` (07:00–22:00 church time). The sync rides those ticks, so a change made in Google at night shows up after 07:00. This keeps Neon asleep at night.
- Assumption: a move in Google that makes the length fall outside 15–240 is stored as is (the column allows 1–1440); the card shows the real length.
- Decision (John, 2026-12-16): when the calendar is disconnected (no row), **Change stays off** on a `via = google` interview. **Cancel is allowed app-only.** It marks the interview Cancelled, sends the candidate the cancel email (no `.ics`, because Google owns the event), and then shows the hiring manager "Also delete it in Google Calendar so Google tells the interviewers". When Reconnect is needed, both stay off, as written.
- Assumption: a remove-only or add-only change on an `ics` interview raises `sequence` once and emails only the removed or added people, as RFC 5546 allows.
