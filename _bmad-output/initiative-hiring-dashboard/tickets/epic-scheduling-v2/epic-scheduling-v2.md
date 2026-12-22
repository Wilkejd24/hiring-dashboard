---
type: epic
title: "Scheduling v2: several interviewers and a backup time"
parent: initiative-hiring-dashboard
covers: [CAP-14]
okrs: [OKR-1]
invariants: [INV-1, INV-5, INV-7, INV-8, INV-9, INV-10]
sources: [_bmad-output/initiative-hiring-dashboard/tickets/epic-interview-scheduling/epic-interview-scheduling.md]
after: [epic-interview-scheduling]
refined: true
status: in-progress
risk: high
---

# Scheduling v2

## Why

The hiring manager asked (2026-12-22, verbatim): *"I'd like to be able to connect other calendars in my org so i can see availability for multiple people on our staff when scheduling interviews. I'd like for both people to be able to confirm they are available. I'd like candidates to pick a primary time and a backup time so we can move quicker if a time doesn't work."*

This replaces epic 14's cut of "reading other interviewers' calendars" and its decision D14-2.

## Requirements

**Story 1: team availability**

- **E15-REQ-01** The schedule and offer-times dialogs shall take staff interviewers and show only times when the hiring manager and all of them are free.
- **E15-REQ-02** Colleagues are read busy/free only, never event details, through the existing connection. If Google won't show someone, that person connects their own calendar once (free/busy permission only).
- **E15-REQ-03** An unreadable calendar is never treated as free: no times are suggested, the person is named, and the connect step is offered.
- **E15-REQ-04** Settings › Calendar shall show whether each interviewer's calendar can be read.

**Story 2: primary and backup**

- **E15-REQ-10** On `/my` the candidate picks a first choice and a backup. The backup is required when at least two offered times are open.
- **E15-REQ-11** Both are held while the interview is pending: the app doesn't suggest or offer them for another interview.

**Story 3: everyone confirms**

- **E15-REQ-20** The interview books only when every interviewer on it has confirmed. With one interviewer it works as today, plus the backup.
- **E15-REQ-21** Each interviewer gets their own email with **Confirm** and **Doesn't work**; the same buttons are on the interview card and in Needs you, and the scheduler sees who has and hasn't answered.
- **E15-REQ-22** If anyone says the first choice doesn't work, everyone is asked about the backup. If that fails too, the candidate gets a short email asking them to pick again from fresh open times.
- **E15-REQ-23** The scheduler can confirm on someone's behalf or replace them. Both are audited.
- **E15-REQ-24** A GET without a signed-in session never confirms, declines or books. Two answers at the same moment book once.

New or changed candidate emails use the editable automatic-email templates.

## Decisions (BMad HQ defaults, accepted by the hiring manager, 2026-12-22)

Only staff with app accounts are interviewers. All the rules above are those defaults.

## Settled

- `calendar.freebusy` covers colleagues here. After story 1 went live (2026-12-22), the hiring manager reported that every colleague shows "Can be read" in Settings › Calendar. No new scope or reconnect. `/my-calendar` stays as the fallback, linked only where a calendar can't be read.

## Stories

One PR each, in order: see `tickets/tickets.toml`. Migrations start at 0057.
