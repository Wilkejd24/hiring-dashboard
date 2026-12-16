---
id: 5
type: story
title: "Let the candidate pick a time"
parent: epic-interview-scheduling
covers: [E14-REQ-40, E14-REQ-41, E14-REQ-42, E14-REQ-43, E14-REQ-44, E14-REQ-45, E14-REQ-46]
okrs: [OKR-1]
invariants: [INV-5, INV-7, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md, docs/brand/DESIGN.md]
after: [3, 4]
refined: false
hitl: false
risk: medium
---

# Let the candidate pick a time

## Description

Instead of fixing a time, the hiring manager offers 2 to 6 open times. The candidate picks one on `/my`, the pick is checked against the hiring manager's calendar again, and it is booked exactly like story 2's Book: Google invites everyone, or `.ics` emails go out. If none work, the candidate says so. Needs you flags an offer nobody picked after 2 business days, and an offer the candidate said doesn't work. Setting up the interview takes no back-and-forth email.

**Data:** `0047_interview_slot.sql` (`interview_slot`; new `interview` columns). **Size:** M. **After:** stories 3 and 4 (shared dialog, card, `/my` interview view and Needs you files).
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 5, D14-6, D14-8; [research](../research-interview-scheduling.md) S3 and Update G2, G6.

## Requirements

- **Data model (`0047_interview_slot.sql`).** In `src/hiring/schema.ts`. Applicant data: purged and exported with the application.
  - `interview_slot`:
    - `id` uuid primary key (v7);
    - `interview_id` uuid not null → `interview.id`;
    - `starts_at` timestamptz not null;
    - `created_at` timestamptz not null default now;
    - unique (`interview_id`, `starts_at`).
  - `interview` gains:
    - `offered_at` timestamptz null; check `status <> 'offered' or offered_at is not null`;
    - `none_work_at` timestamptz null;
    - `none_work_note` text null, at most 500 characters; check `none_work_note is null or none_work_at is not null`;
    - `fallback_at` timestamptz null (a pick booked by `.ics` because Google failed); `fallback_dismissed_at` timestamptz null.
- **E14-REQ-40 — Pick mode.**
  - The dialog shall offer "Book a time" or "Let <candidate first name> pick".
  - In pick mode the dialog shall let the user tick 2–6 suggestions, or add times by hand, all with one length.
  - IF fewer than 2 or more than 6 distinct times are given, THEN the server shall refuse with a field message.
  - IF a time is before now plus the minimum notice, THEN the server shall refuse it with a field message.
  - Where, interviewers and note shall work as in Book.
- **E14-REQ-41 — Send offered times.**
  - The server shall save the interview `offered` with `offered_at` now, `starts_at` null, `via` null, and one `interview_slot` per time.
  - The server shall create no calendar event and hold nothing on the calendar (D14-6).
  - The server shall email the candidate an `interview` message, subject "Pick a time for your interview", through `emailLinkTx`.
  - The email shall list the times in church time with "Central Time" and give the personal link to `/my`.
  - `LinkEmail.kind` and `LinkIssueReason` shall gain `interview`, so the stored copy shows "[personal link]".
  - The server shall email no interviewer at this point.
- **E14-REQ-42 — Offered times on `/my`.**
  - The candidate's page shall list each slot still in the future, in church time and the browser's local time.
  - WHILE the calendar is `connected`, the page shall read free/busy once on load and hide slots that are now busy, with story 2's buffer.
  - WHILE the calendar is not `connected`, the page shall hide slots that overlap another Scheduled interview of any of the same interviewers.
  - IF free/busy fails on load, THEN the page shall list every future slot; the pick re-checks.
  - IF no slot is left, THEN the page shall say "These times have passed. We'll send new ones."
- **E14-REQ-43 — The pick.**
  - The pick (`POST /my/interview/<interviewId>/pick`, same-origin, cookie link only) shall run in one transaction.
  - The server shall lock the `interview` row (`for update`) and take story 2's per-interviewer advisory locks, in user-id order.
  - IF the interview is no longer `offered`, or the slot has passed, THEN the server shall refuse and save nothing.
  - WHILE connected, the server shall re-read free/busy for the slot.
  - IF the slot is busy, THEN the server shall refuse and save nothing.
  - WHILE not connected, IF the slot overlaps another Scheduled interview of any of the same interviewers, THEN the server shall refuse and save nothing.
  - On a refusal the page shall say "That time was just taken" and show the remaining free slots.
  - WHEN the pick passes, the server shall book exactly as E14-REQ-14 (connected) or E14-REQ-16 (not connected), with `starts_at` from the slot.
  - IF Google fails with `unavailable` or `invalid_grant` at pick time, THEN the server shall book by `.ics` and set `fallback_at`.
  - Needs you shall then list "Booked by email invite: Google didn't respond" (through story 4's alerts) until dismissed.
  - After the pick, the page shall show "Your interview" (story 4).
- **E14-REQ-44 — None of these work.**
  - The page shall offer "None of these work" with an optional note of at most 500 characters.
  - WHEN sent, the server shall set `none_work_at` and `none_work_note` and keep the interview `offered`.
- **E14-REQ-45 — Needs you and the card.**
  - New Needs you key `time_not_picked`, label "Time not picked", action `profile`.
  - Needs you shall flag it for an open application with an `offered` interview when `withinBusinessDays(offered_at, now, 2, CHURCH_TIME_ZONE)` is false and `none_work_at` is null.
  - New Needs you key `times_dont_work`, label "Times don't work", action `profile`.
  - Needs you shall flag it for an open application with an `offered` interview whose `none_work_at` is set.
  - WHEN every slot of an `offered` interview has passed, the card shall show "All offered times have passed".
  - The card shall offer "Offer new times" and "Cancel" on an `offered` interview to users with `message.send`.
  - WHEN new times are sent, the server shall replace the slots, set `offered_at` now, clear `none_work_at` and `none_work_note`, and email the candidate again (E14-REQ-41).
- **E14-REQ-46 — Cancel offered times.**
  - Cancelling an `offered` interview shall set story 3's cancel columns.
  - The server shall email only the candidate an `interview` message "Your interview times are withdrawn", with the note.
  - The server shall send no `.ics` and call no Google endpoint.
- **Purge, export, audit.**
  - `src/hiring/purge.ts` shall delete `interview_slot` before `interview`; `PURGE_HANDLED_TABLES` lists it.
  - `src/records/candidate-export.ts` shall add each interview's slots and the none-work fields.
  - The server shall record `interview.times_offered` with ids and the slot count.
  - The server shall record `interview.time_picked` and `interview.none_work` as the applicant actor, with ids and whether a note was given.
  - The server shall record `interview.pick_refused` with ids and the rule `taken`, `passed` or `not_offered`.
  - No audit detail shall hold note text, an address or a time.

## Invariants & Boundaries

- INV-5 — nobody left hanging: the "Pick a time" email and the booked email are `interview` messages and count as contact (OKR-1: 0 back-and-forth emails).
- INV-7 — church owns the data: slots and the none-work note are exported.
- INV-8 — applicant sees own only: pick and note act on the cookie's application only; another application's interview id is a 404.
- INV-9 — every access recorded: offer, pick, none work and refusals audited, ids only.
- D14-6: offered times are never held on the calendar. Nothing is booked without a person: the hiring manager offers, the candidate picks.

### Files this story owns

- `db/migrations/0047_interview_slot.sql` + meta
- `src/hiring/schema.ts` (`interview_slot`, `interview` columns)
- `src/hiring/interviews.ts`, `src/access/interviews.ts` (offer, offer again, pick, none work, cancel offered: append)
- `src/access/applicant.ts` (pick, none work, slots view; `LinkEmail` and `LinkIssueReason` gain `interview`)
- `src/hiring/needs-you.ts` (two keys and their facts), `src/access/needs-you.ts` (passes the facts)
- `src/hiring/interview-alerts.ts` (fallback alert)
- `src/hiring/purge.ts`, `src/records/candidate-export.ts` (slots)
- `src/comms/interview-emails.ts` (pick and withdrawn wording)
- `app/(staff)/roles/[roleId]/applications/[applicationId]/schedule-interview-dialog.tsx` (pick mode), `interviews-card.tsx` (offered state)
- `app/(apply)/my/interview.tsx` (pick list), `app/(apply)/my/pick-time-form.tsx` (new), `app/(apply)/my/interview/[interviewId]/pick/route.ts` (new)
- `tests/integration/interview-pick.test.ts` (new), `needs-you.test.ts`; `tests/e2e/interview-pick.spec.ts` (new)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-40 | 1 time; 7 times; a time inside the minimum notice | Refused with field messages | integration |
| E14-REQ-41 | Offer 3 times with 1 staff | `offered`; 3 slots; 1 captured email to the candidate, no attachment; stored copy has "[personal link]"; fake log has no event call | integration |
| E14-REQ-42 connected | Fake busy over one slot | That slot hidden on `/my` | integration + e2e |
| E14-REQ-42 not connected | Staff already Scheduled 10:00–11:00; slot 10:30 | Slot hidden | integration |
| E14-REQ-43 Google | Candidate picks, connected | `scheduled`, `via = google`; fake log: insert with `sendUpdates=all`; candidate "booked" email | integration + e2e |
| E14-REQ-43 .ics | Candidate picks, not connected | `via = ics`; candidate and staff each get REQUEST, one ATTENDEE | integration |
| Two concurrent picks | Two offered interviews sharing a staff member; both candidates pick overlapping slots at once | Exactly one `scheduled`; the other "That time was just taken"; one event or one set of `.ics` | integration |
| Same candidate twice | Two picks at once on one interview | One saved; one booking | integration |
| E14-REQ-43 busy | Fake marks the slot busy after the page loaded | Refused "That time was just taken"; still `offered` | integration |
| E14-REQ-43 fallback | Fake answers 503 on insert during the pick | Booked `via = ics`; `fallback_at` set; Needs you item shown | integration + e2e |
| E14-REQ-44 | None of these work with a note | `none_work_at` set; still `offered` | integration + e2e |
| E14-REQ-45 time | Offered Friday 09:00 Central | Not flagged the next Tuesday morning; flagged Wednesday | integration |
| E14-REQ-45 none | None work sent | "Times don't work" chip; action opens profile | integration + e2e |
| E14-REQ-45 again | Offer new times | Old slots gone; flags cleared; new email | integration |
| E14-REQ-45 passed | All slots passed | Card shows "All offered times have passed" with both actions | e2e |
| E14-REQ-46 | Cancel an offered interview with a note | Candidate gets "withdrawn" with the note; no `.ics`; no Google call | integration |
| INV-5 contact | Pick email Sent | Counts as last contact | integration |
| INV-8 | Cookie for application A; pick on B's interview | 404; nothing saved | integration |
| Purge/export | Interview with slots | Slots purged with the application; export lists them and the none-work note | integration |
| Audit | Offer, pick, none work, refused pick | Events with ids only; no note text, address or time | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, offer three suggested times, pick one as the candidate on `/my`: the interview turns Scheduled and the event appears on the hiring manager's calendar with Google's invites sent.

## References

- parent — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md`, Requirements story 5, D14-6, D14-8
- research — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/research-interview-scheduling.md`, S3, Update G2, G6
- design — `docs/brand/DESIGN.md`

## Notes

- Deviation (code over epic): the epic's file table leaves out `src/comms/interview-emails.ts` (wording) and `src/hiring/interview-alerts.ts` (the fallback alert, story 4's file).
- Deviation (code over epic): candidate steps post to `app/(apply)/my/steps/[stepId]/route.ts`; the pick follows that pattern at `app/(apply)/my/interview/[interviewId]/pick/route.ts`, one route for "pick" and "none work".
- Decision (Sofia, 2026-12-16): the fallback alert needs a column, so `0047` adds `fallback_at` and `fallback_dismissed_at` beside the none-work columns the epic names.
- Assumption: the pick holds the per-interviewer advisory locks while Google is called (story 2's rule), so two picks that share the hiring manager can't both win, connected or not.
- Assumption: the `/my` list and the pick's re-check both add story 2's buffer before and after, as suggestions do.
- Assumption: "Time not picked" and "Times don't work" apply only to applications with no outcome, like the other Needs you reasons.
