---
id: 3
type: story
title: "Interviews in Needs you and on the candidate's page"
parent: epic-interview-scheduling
covers: [E14-REQ-20, E14-REQ-21, E14-REQ-22]
okrs: []
invariants: [INV-1, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md, docs/brand/DESIGN.md]
after: [1]
refined: false
hitl: false
risk: medium
---

# Interviews in Needs you and on the candidate's page

## Description

Staff see the coming week's interviews where they start their day. After an interview, each staff interviewer is reminded to write a note. The candidate sees their interview on their own page, in church time and their own time, with "Add to calendar".

**Data:** none. **Size:** M. **After:** story 1. Can run beside story 2.
**Spec:** [epic](../epic-interview-scheduling.md) Requirements story 3, D14-4, D14-7.

## Requirements

- **E14-REQ-20 — Interviews this week.**
  - New `interviewsThisWeekTx(tx, userId, all)` in `src/hiring/needs-you.ts` shall return Scheduled interviews starting from now to 7 days ahead, soonest first.
  - Each row shall carry when, candidate name, role title, place, role id and application id.
  - Rows shall leave out archived people.
  - WHEN `all` is false, the read shall return only interviews where the user is a staff interviewer.
  - New `listInterviewsThisWeek(actor)` in `src/access/needs-you.ts` shall need `candidate.view` and pass `all` = `can(appRole, "message.send")`.
  - `listInterviewsThisWeek` shall record `interviews_this_week.listed` with the count only.
  - Needs you (`needs-you-home.tsx`) shall show an "Interviews this week" card above the role groups only when there are rows.
  - The Roles page shall show the same card above "Notes to write" for users without `candidate.manage`, only when there are rows.
  - Each row shall link to the candidate's profile.
  - The card shall write the day as "Today" or "Tomorrow" in church time, and otherwise as the weekday and date.
  - Needs you shall not show "Nothing needs you right now" while it shows interviews.
- **E14-REQ-21 — Notes to write.**
  - `notesToWriteTx` shall also list an application when the user is a staff interviewer on an interview that ended in the last 14 days.
  - That rule shall apply only when the user wrote no note on that application since the interview ended.
  - That rule shall apply to unarchived applications with no outcome, whatever their stage.
  - An application shall appear once, even when both rules match.
- **E14-REQ-22 — Your interview on `/my`.**
  - `getApplicantPage` in `src/access/applicant.ts` shall add the application's interviews to the view, read from the link's application only.
  - The view shall hold each Scheduled interview that has not ended, and each interview cancelled in the last 7 days.
  - The view shall hold title, start, length, place kind, place, interviewer names, note and status.
  - The view shall never hold guest emails, staff emails or another application's interviews.
  - New `app/(apply)/my/interview.tsx` shall show "Your interview" for each one.
  - The page shall show the date and time in church time with "Central Time".
  - WHEN the browser's time zone gives a different local time, the page shall also show the local time.
  - The page shall show a map link (`https://www.google.com/maps/search/?api=1&query=<place>`) for In person, the link for Video, and the details for Phone.
  - The page shall show the interviewers' names and the note.
  - The page shall show "Add to calendar" for a Scheduled interview.
  - The page shall show a cancelled interview as "Cancelled" with no Add to calendar.
  - The page shall leave out ended interviews.
- **"Add to calendar" route.**
  - New `GET /my/interview/<interviewId>/ics` shall return the current `.ics` for an interview of the cookie's application.
  - The file shall have `METHOD:REQUEST`, the interview's UID and current SEQUENCE, and the candidate as the only ATTENDEE.
  - The response shall send `Content-Type: text/calendar`, `Content-Disposition: attachment; filename="interview.ics"`, `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.
  - IF the interview is not the cookie's application's, or is not Scheduled, THEN the route shall answer 404.
  - IF the link no longer works, THEN the route shall answer 403.
  - The route shall record `interview.ics_downloaded` (once an hour per link), with ids only.

## Invariants & Boundaries

- INV-1 — shared by choice: an interviewer sees only the interviews they are on; `message.send` users see all.
- INV-8 — applicant sees own only: the interview list and the `.ics` come from the link's application, never from the request.
- INV-9 — every access recorded: staff list and applicant download audited, counts and ids only.
- Read only: nothing here sends an email or changes an interview.
- The Hired welcome view on `/my` stays as it is.

### Files this story owns

- `src/hiring/needs-you.ts` (`notesToWriteTx`, `interviewsThisWeekTx`), `src/access/needs-you.ts`
- `app/(staff)/needs-you/needs-you-home.tsx` (the section), `app/(staff)/page.tsx` (reads and passes it), `app/(staff)/roles/page.tsx` (interviewer's section)
- `src/access/applicant.ts` (the applicant's interviews read, the `.ics` read)
- `app/(apply)/my/page.tsx`, `app/(apply)/my/interview.tsx` (new), `app/(apply)/my/interview/[interviewId]/ics/route.ts` (new)
- Tests: `tests/integration/needs-you.test.ts`, `tests/integration/applicant-page.test.ts`, `tests/e2e/interviews.spec.ts`, `tests/e2e/needs-you.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E14-REQ-20 window | Interviews yesterday, in 2 hours, in 6 days, in 8 days, one cancelled | Rows: in 2 hours ("Today"), in 6 days; soonest first | integration |
| E14-REQ-20 who | Interviewer A on one, B on none; hiring manager | A sees 1 on Roles; B sees no card; hiring manager sees all on Needs you | integration + e2e |
| E14-REQ-20 empty | No interviews | No card on either page | e2e |
| E14-REQ-20 only interviews | Nothing else needs the hiring manager | Card shows; no "Nothing needs you right now" | e2e |
| E14-REQ-21 | Interviewer on an interview that ended yesterday, no note | Listed in Notes to write once | integration |
| E14-REQ-21 note | They then write a note | Not listed | integration |
| E14-REQ-21 old | Interview ended 15 days ago | Not listed by this rule | integration |
| E14-REQ-22 | Candidate with a Scheduled interview | Your interview with Central Time, place, names, note | e2e |
| E14-REQ-22 zone | Browser in `America/New_York` | Also shows Eastern local time; in `America/Chicago`, one time only | e2e |
| E14-REQ-22 cancelled | Cancelled 3 days ago; another 8 days ago | First shows Cancelled; second hidden | integration |
| INV-8 page | Two applications, each with an interview | Each page shows only its own | integration |
| INV-8 .ics | Cookie for application A, interview id of B | 404 | integration |
| .ics download | Valid request | `text/calendar`; same UID and SEQUENCE as the last email; one ATTENDEE, the candidate | integration |
| Link ended | Expired link cookie | 403 | integration |
| Audit | Staff list, applicant download | `interviews_this_week.listed` with count; `interview.ics_downloaded` with ids | integration |
| All | typecheck, lint, `npm test`, `npm run e2e -- --trace off` | Pass | CI + local |

## Notes

- Deviation (code over epic): E14-REQ-20 says Needs you shows interviewers their interviews. In the code, only users with `candidate.manage` see Needs you (`app/(staff)/page.tsx` redirects others to `/roles`), and interviewers see "Notes to write" on the Roles page. So an interviewer's "Interviews this week" goes on the Roles page, and this story also owns `app/(staff)/page.tsx` and `app/(staff)/roles/page.tsx`.
- Deviation (code over epic): "Notes to write" is shown only to users without `candidate.manage`. The hiring manager, though always on the invite, does not see these rows. Kept as is.
- Assumption: the interview rule in "Notes to write" ignores the role's status and the "past first stage" rule, so a first-stage interview counts.
- Assumption: no UX companion exists; the section uses the Card and list row patterns already on Needs you and the Roles page.
