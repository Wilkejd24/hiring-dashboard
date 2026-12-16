---
id: 4
type: story
title: "Interviews in Needs you, the Roles page and the candidate's page"
parent: epic-interview-scheduling
covers: [E14-REQ-30, E14-REQ-31, E14-REQ-32, E14-REQ-33]
okrs: []
invariants: [INV-1, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, docs/brand/DESIGN.md]
after: [2]
refined: false
hitl: false
risk: medium
---

# Interviews in Needs you, the Roles page and the candidate's page

## Description

Staff see the coming week's interviews where they start their day: the hiring manager on Needs you, interviewers on the Roles page. Needs you also says when the calendar needs reconnecting and when an interview was moved or cancelled in Google Calendar. After an interview, each staff interviewer is reminded to write a note. The candidate sees their interview on `/my`, in church time and their own time, with "Add to calendar".

**Data:** none. **Size:** M. **After:** story 2. Runs beside story 3 (no shared file).
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 4, D14-5, D14-7, D14-9, D14-11.

## Requirements

- **E14-REQ-30 — Interviews this week.**
  - New `interviewsThisWeekTx(tx, userId, all, now)` in `src/hiring/needs-you.ts` shall return Scheduled interviews starting from now to 7 days ahead, soonest first.
  - Each row shall carry start, length, title, candidate name, role title, place kind, place, Meet URL, role id and application id.
  - The read shall leave out archived people.
  - WHEN `all` is false, the read shall return only interviews where the user is in `interview_interviewer`.
  - New `listInterviewsThisWeek(actor)` in `src/access/needs-you.ts` shall need `candidate.view` and pass `all` = `can(appRole, "candidate.manage")`.
  - `listInterviewsThisWeek` shall record `interviews_this_week.listed` with the count only.
  - Needs you (`needs-you-home.tsx`) shall show an "Interviews this week" card above the role groups only when there are rows.
  - The Roles page shall show the same card above "Notes to write" for users without `candidate.manage`, only when there are rows.
  - Each row shall link to the candidate's profile and show the Meet link when there is one.
  - The card shall write the day as "Today" or "Tomorrow" in church time, and otherwise as the weekday and date.
  - Needs you shall not show "Nothing needs you right now" while it shows interviews.
- **E14-REQ-31 — Calendar alerts (`src/hiring/interview-alerts.ts`, `src/access/interview-alerts.ts`, new).**
  - WHILE the connection is `reconnect_needed`, Needs you shall show "Calendar needs reconnecting" with a link to `/settings/calendar`.
  - Needs you shall list "Changed in Google Calendar" for each interview with `google_change` set and `google_change_dismissed_at` null.
  - Each item shall say "Moved to <new time>" or "Cancelled in Google", with the candidate's name and role.
  - Each item shall offer "Tell <first name>", linking to the profile with `?open=message`.
  - Each item shall offer "Dismiss", which sets `google_change_dismissed_at` (needs `candidate.manage`).
  - Dismiss shall record `interview.alert_dismissed` with ids only.
  - The alerts read shall leave out archived people and applications purged since.
- **E14-REQ-32 — Notes to write.**
  - `notesToWriteTx` shall also list an application when the user is in `interview_interviewer` on an interview that ended in the last 14 days.
  - That rule shall apply only when the user wrote no note on that application since the interview ended.
  - That rule shall apply to unarchived applications with no outcome, whatever their stage or role status.
  - An application shall appear once, even when both rules match.
- **E14-REQ-33 — Your interview on `/my`.**
  - `getApplicantPage` in `src/access/applicant.ts` shall add the application's interviews to the view, read from the cookie's application only.
  - The view shall hold each Scheduled interview that has not ended, and each interview cancelled in the last 7 days.
  - The view shall hold title, start, length, place kind, place, Meet URL, interviewers' first names, note and status.
  - The view shall never hold an email address, an event id or another application's interviews.
  - New `app/(apply)/my/interview.tsx` shall show "Your interview" for each one.
  - The page shall show the date and time in church time with "Central Time".
  - WHEN the browser's time zone gives a different local time, the page shall also show the local time.
  - The page shall show a map link (`https://www.google.com/maps/search/?api=1&query=<place>`) for In person, the Meet or video link, and the details for Phone.
  - The page shall show the interviewers' first names and the note.
  - The page shall show "Add to calendar" for a Scheduled interview.
  - The page shall show a cancelled interview as "Cancelled" with no Add to calendar.
  - The page shall leave out ended interviews.
- **"Add to calendar" route.**
  - New `GET /my/interview/<interviewId>/ics` shall return an `.ics` for a Scheduled interview of the cookie's application.
  - The file shall have `METHOD:PUBLISH`, the interview's `ical_uid` and `sequence`, and no `ATTENDEE`.
  - The response shall send `Content-Type: text/calendar; charset=utf-8`, `Content-Disposition: attachment; filename="interview.ics"`, `Cache-Control: private, no-store`.
  - IF the interview is not the cookie's application's, or is not Scheduled, THEN the route shall answer 404.
  - IF the link no longer works, THEN the route shall answer 403.
  - The route shall record `interview.ics_downloaded` (once an hour per link) with ids only.

## Invariants & Boundaries

- INV-1 — shared by choice: an interviewer sees only interviews they are on; `candidate.manage` users see all.
- INV-8 — applicant sees own only: the interview list and the `.ics` come from the cookie's application, never from the request.
- INV-9 — every access recorded: staff lists, dismiss and the applicant download are audited, ids and counts only.
- Read only apart from Dismiss: nothing here sends an email or changes an interview's time or status.
- The Hired welcome view on `/my` stays as it is.

### Files this story owns

- `src/hiring/needs-you.ts` (`interviewsThisWeekTx`, `notesToWriteTx`), `src/access/needs-you.ts`
- `src/hiring/interview-alerts.ts`, `src/access/interview-alerts.ts` (new)
- `app/(staff)/needs-you/needs-you-home.tsx` (two sections), `app/(staff)/page.tsx` (reads and passes them), `app/(staff)/roles/page.tsx` (interviewer's section)
- `src/access/applicant.ts` (the applicant's interviews, the `.ics` read)
- `app/(apply)/my/page.tsx`, `app/(apply)/my/interview.tsx` (new), `app/(apply)/my/interview/[interviewId]/ics/route.ts` (new)
- `tests/integration/needs-you.test.ts`, `interview-alerts.test.ts` (new), `applicant-page.test.ts`; `tests/e2e/interviews.spec.ts`, `tests/e2e/needs-you.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-30 window | Interviews yesterday, in 2 hours, in 6 days, in 8 days, one cancelled | Rows: in 2 hours ("Today"), in 6 days; soonest first | integration |
| E14-REQ-30 who | Interviewer A on one, B on none; hiring manager | A sees 1 on Roles; B sees no card; hiring manager sees all on Needs you | integration + e2e |
| E14-REQ-30 only | Nothing else needs the hiring manager | Card shows; no "Nothing needs you right now" | e2e |
| E14-REQ-31 reconnect | Connection set `reconnect_needed` | "Calendar needs reconnecting" with the Settings link | e2e |
| E14-REQ-31 changed | Seed `google_change` `moved` and `cancelled` | Two items; Tell opens the message dialog; Dismiss hides one and audits | integration + e2e |
| E14-REQ-32 | Interviewer on an interview that ended yesterday, no note | Listed in Notes to write once | integration |
| E14-REQ-32 note | They then write a note | Not listed | integration |
| E14-REQ-32 old | Interview ended 15 days ago | Not listed by this rule | integration |
| E14-REQ-33 | Candidate with a Scheduled Meet interview | Your interview with Central Time, Meet link, first names, note | e2e |
| E14-REQ-33 zone | Browser in `America/New_York`; in `America/Chicago` | Eastern local time also shown; one time only | e2e |
| E14-REQ-33 cancelled | Cancelled 3 days ago; another 8 days ago | First shows Cancelled; second hidden | integration |
| INV-8 page | Two applications, each with an interview | Each page shows only its own; no `@` in the view | integration |
| INV-8 .ics | Cookie for application A, interview id of B | 404 | integration |
| .ics download | `via = ics` and `via = google` interviews | `text/calendar`; UID = `ical_uid`; SEQUENCE = `sequence`; no ATTENDEE | integration |
| Link ended | Expired link cookie | 403 | integration |
| Audit | Staff list, dismiss, applicant download | `interviews_this_week.listed` count; `interview.alert_dismissed`, `interview.ics_downloaded` ids | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

Verify: on the preview, with an interview tomorrow, the hiring manager's Needs you shows it under Interviews this week, the interviewer's Roles page shows it, and the candidate's `/my` shows Your interview and downloads an `.ics` that opens at the right time.

## References

- parent — `_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md`, Requirements story 4, D14-11
- design — `docs/brand/DESIGN.md`

## Notes

- Deviation (code over epic): only users with `candidate.manage` see Needs you (`app/(staff)/page.tsx` redirects others to `/roles`), and interviewers see "Notes to write" on the Roles page. So an interviewer's "Interviews this week" goes on the Roles page (D14-11).
- Deviation (code over epic): "Notes to write" is shown only to users without `candidate.manage`. The hiring manager, though always on the interview, does not see these rows. Kept as is.
- Deviation: the epic lists the alerts under `src/hiring/needs-you.ts`. That file says "Nothing here writes", and Dismiss writes, so the alerts and Dismiss go in new `interview-alerts.ts` files. This also keeps story 4 off `src/hiring/interviews.ts`, which story 3 edits at the same time.
- Assumption: "Add to calendar" uses `METHOD:PUBLISH` with the same UID, not `REQUEST`, so a calendar adds or updates the event without asking the candidate to reply as an attendee. For `via = google` the UID is the Google event's `iCalUID`, so it merges with Google's invite.
- Assumption: the interview rule in "Notes to write" ignores the role's status and the "past first stage" rule, so a first-stage interview counts.
- Assumption: no UX companion exists; the sections use the Card and list row patterns already on Needs you and the Roles page.
