---
id: 4
type: story
title: "Let the candidate pick a time"
parent: epic-interview-scheduling
covers: [E14-REQ-30, E14-REQ-31, E14-REQ-32, E14-REQ-33, E14-REQ-34, E14-REQ-35, E14-REQ-36]
okrs: []
invariants: [INV-5, INV-7, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, docs/brand/DESIGN.md]
after: [1, 2]
refined: false
hitl: false
risk: medium
---

# Let the candidate pick a time

## Description

Instead of fixing a time, the hiring manager offers 2 to 6 times. The candidate picks one on their own page, and everyone gets the invites from story 1. If none work, the candidate says so. Needs you flags an offer nobody picked after 2 business days, and an offer the candidate said doesn't work. No email back-and-forth is needed.

**Data:** 1 migration, number assigned by BMad HQ (`interview_slot`; new `interview` columns). **Size:** M. **After:** stories 1 and 2. Build after story 3 or rebase on it before review: both touch `src/hiring/needs-you.ts` and `app/(apply)/my/interview.tsx`.
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 4, D14-5; [research](../research-interview-scheduling.md) S3.

## Requirements

- **Data model (migration).** In `src/hiring/schema.ts`. Applicant data: purged and exported with the application.
  - `interview_slot`:
    - `id` uuid primary key (v7);
    - `interview_id` uuid not null → `interview.id`;
    - `starts_at` timestamptz not null;
    - `created_at` timestamptz not null default now;
    - unique (`interview_id`, `starts_at`).
  - `interview` gains:
    - `offered_at` timestamptz null: when the current times were offered; check `status <> 'offered' or offered_at is not null`;
    - `none_work_at` timestamptz null: when the candidate said none work;
    - `none_work_note` text null, at most 500 characters; check `none_work_note is null or none_work_at is not null`.
- **E14-REQ-30**
  - The schedule dialog shall offer "Fixed time" or "Let <first name> pick".
  - In pick mode the dialog shall ask for 2 to 6 distinct start times and one length.
  - IF a time is less than 2 hours ahead, THEN the server shall refuse it with a field message.
  - Where, interviewers, guests and note shall work as in Fixed time.
- **E14-REQ-31**
  - WHEN offered times are sent, the server shall save the interview as `offered` with `offered_at` now and one `interview_slot` per time.
  - WHEN offered times are sent, the server shall email the candidate a message of kind `interview` with subject "Pick a time for your interview".
  - The email shall list the times in church time and give a button to the candidate's page.
  - The email shall carry the personal link through `emailLinkTx` (`kind` `interview`, reason `interview`), so the stored copy is redacted.
  - The server shall send no `.ics` and email no interviewer or guest at this point.
- **E14-REQ-32**
  - The candidate's page shall list each offered time that is still in the future and free, in church time and the browser's local time.
  - A time is free when no other Scheduled interview overlaps it for any of the interview's staff interviewers.
  - WHEN the candidate picks a time and confirms, the server shall set the interview `scheduled` with `starts_at` from that slot and `sequence` 0.
  - WHEN the pick is saved, the server shall send everyone the story 1 invites, with Reply-To the scheduler.
  - After the pick, the page shall show "Your interview" (story 3).
- **E14-REQ-33**
  - The pick (`POST /my/interview/<interviewId>/pick`, same-origin, cookie link only) shall run in one transaction.
  - The transaction shall lock the `interview` row (`for update`) and take a transaction advisory lock per staff interviewer, in user-id order.
  - IF the slot now overlaps another Scheduled interview of any of the same staff, THEN the server shall refuse the pick and save nothing.
  - IF the interview is no longer `offered`, or the slot has passed, THEN the server shall refuse the pick and save nothing.
  - On a refusal the page shall say "That time was just taken" and show the remaining free times.
- **E14-REQ-34**
  - The candidate's page shall offer "None of these work" with an optional note of at most 500 characters.
  - WHEN the candidate sends it, the server shall set `none_work_at` and `none_work_note` and keep the interview `offered`.
- **E14-REQ-35**
  - New Needs you key `time_not_picked`, label "Time not picked", action `profile`.
  - Needs you shall flag `time_not_picked` for an open application with an `offered` interview when `withinBusinessDays(offered_at, now, 2, CHURCH_TIME_ZONE)` is false and `none_work_at` is null.
  - New Needs you key `times_dont_work`, label "Times don't work", action `profile`.
  - Needs you shall flag `times_dont_work` for an open application with an `offered` interview whose `none_work_at` is set.
  - The card shall show "Offer new times" on an `offered` interview to users with `message.send`.
  - WHEN new times are sent, the server shall replace the slots, set `offered_at` now, clear `none_work_at` and `none_work_note`, and email the candidate again (E14-REQ-31).
- **E14-REQ-36**
  - WHEN every slot of an `offered` interview has passed, the card shall show "All offered times have passed".
  - That state shall offer "Offer new times" and "Cancel".
  - Cancelling an `offered` interview shall set the story 2 cancel columns and email the candidate only, with no `.ics`.
- **Audit (INV-9).**
  - The server shall record `interview.times_offered` with ids and the slot count.
  - The server shall record `interview.time_picked` and `interview.none_work` as the applicant actor, with ids (and whether a note was given).
  - The server shall record `interview.pick_refused` with ids and the rule `taken` or `passed`.
  - No audit detail shall hold note text, an address or a time.
- **Purge and export.** `src/hiring/purge.ts` deletes `interview_slot` before `interview`; `PURGE_HANDLED_TABLES` lists it. `src/records/candidate-export.ts` adds each interview's slots and the none-work fields.

## Invariants & Boundaries

- INV-5 — nobody left hanging: the "Pick a time" email and the invites are `interview` messages and count as contact.
- INV-7 — church owns the data: slots and the none-work note are exported.
- INV-8 — applicant sees own only: the pick and the note act on the cookie's application only; another application's interview id is a 404.
- INV-9 — every access recorded: offer, pick, none work and refusals audited, ids only.
- Clashes are checked only against app interviews (D14-5). No Google free/busy.
- Nothing is scheduled without a person: the hiring manager offers, the candidate picks.

### Files this story owns

- `db/migrations/<n>_interview_slot.sql` + meta (number from BMad HQ)
- `src/hiring/schema.ts` (`interview_slot`, `interview` columns)
- `src/hiring/interviews.ts`, `src/access/interviews.ts` (offer, offer again, cancel offered: append)
- `src/access/applicant.ts` (pick, none work; `LinkEmail` and `LinkIssueReason` gain `interview`)
- `src/hiring/needs-you.ts` (two keys and their facts), `src/access/needs-you.ts` (passes the facts)
- `src/hiring/purge.ts`, `src/records/candidate-export.ts` (slots)
- `src/comms/interview-emails.ts` (pick wording)
- `app/(staff)/roles/[roleId]/applications/[applicationId]/schedule-interview-dialog.tsx` (pick mode), `interviews-card.tsx` (offered state)
- `app/(apply)/my/interview.tsx` (pick list), `app/(apply)/my/pick-time-form.tsx` (new), `app/(apply)/my/interview/[interviewId]/pick/route.ts` (new)
- `tests/integration/interview-pick.test.ts` (new), `tests/integration/needs-you.test.ts`, `tests/e2e/interview-pick.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-30 | 1 time; 7 times; a time 1 hour ahead | Refused with field messages | integration |
| E14-REQ-31 | Offer 3 times with 1 staff + 1 guest | Interview `offered`; 3 slots; 1 captured email to the candidate, no attachment; stored copy has "[personal link]" | integration |
| E14-REQ-32 free | Staff already Scheduled 10:00–11:00; slot at 10:30 | Slot not listed on the page | integration |
| E14-REQ-32 pick | Candidate picks a slot | `scheduled`, `starts_at` = slot, `SEQUENCE:0`; candidate, staff and guest each get REQUEST, one ATTENDEE each | integration + e2e |
| E14-REQ-33 race | Two interviews share a staff member; both candidates pick overlapping slots at once | Exactly one `scheduled`; the other refused "That time was just taken" | integration |
| E14-REQ-33 double | Same candidate picks twice at once | One pick saved; one set of invites | integration |
| E14-REQ-33 passed | Slot in the past | Refused; nothing saved | integration |
| E14-REQ-34 | None of these work with a note | `none_work_at` set; still `offered` | integration + e2e |
| E14-REQ-35 time | Offered Friday 09:00 Central | Not flagged the next Tuesday; flagged Wednesday | integration |
| E14-REQ-35 none | None work sent | "Times don't work" chip; action opens profile | integration + e2e |
| E14-REQ-35 again | Offer new times | Old slots gone; flags cleared; new email sent | integration |
| E14-REQ-36 | All slots passed | Card shows "All offered times have passed" with both actions | e2e |
| INV-5 contact | Pick email Sent | Counts as last contact | integration |
| INV-8 | Cookie for application A; pick on B's interview | 404; nothing saved | integration |
| Purge/export | Interview with slots | Slots purged with the application; export lists them and the none-work note | integration |
| Audit | Offer, pick, none work, refused pick | Events with ids only; no note text or address | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

## Notes

- Deviation (code over epic): the epic's file table leaves out `src/access/needs-you.ts`, `src/hiring/purge.ts`, `src/records/candidate-export.ts` and `src/comms/interview-emails.ts`, which this story needs for the facts, purge, export and wording.
- Deviation (code over epic): the pick needs a POST route beside `/my`, as candidate steps use `app/(apply)/my/steps/[stepId]/route.ts`. It is added at `app/(apply)/my/interview/[interviewId]/pick/route.ts`.
- Assumption: two picks on different interviews that share staff are serialised by a per-staff advisory lock; the epic's "row lock" alone covers only the same interview.
- Assumption: cancelling a Times offered interview emails only the candidate ("Your interview times are withdrawn", with the note) and sends no `.ics`, since nobody got an invite. The epic does not give this wording.
- Assumption: "Time not picked" and "Times don't work" apply only to applications with no outcome, like the other Needs you reasons.
