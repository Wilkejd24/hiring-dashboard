---
id: 4
type: story
title: "Start onboarding"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-22, E08-REQ-23, E08-REQ-24, E08-REQ-25, E08-REQ-26, E08-REQ-27, E08-REQ-28, E08-REQ-29, E08-REQ-30, E08-REQ-31, E08-REQ-32, E08-REQ-54, E08-REQ-55, E08-REQ-56]
okrs: [OKR-4]
invariants: [INV-7, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: [1, 3]
refined: true
hitl: false
risk: medium
---

# Start onboarding

## Description

From a Hired profile the hiring manager starts onboarding from a template, edits that person's checklist, and staff tick or skip tasks until it reads Ready.

**Lane:** O. **Size:** M. **Data:** Yes: `onboarding_task` table; `onboarding` gains template_id, status, cancelled_at and reason; history kinds for onboarding. **Personal data:** No (task titles and states).
**Screens:** Hired profile: Onboarding section; start dialog; task dialog.

## Requirements

- **E08-REQ-22 — Start:** WHEN a user with `onboarding.manage` chooses Start onboarding on a Hired application and picks a template, the hiring dashboard shall copy the template's tasks onto that application. Each copied task's due date shall be the start date plus its due day.
- **E08-REQ-23 — Applies-if:** The hiring dashboard shall leave out tasks whose flags do not match the role. For example, a minors-only task is left out on a role that does not work with minors.
- **E08-REQ-24 — One at a time:** An application shall have at most one onboarding.
- **E08-REQ-25 — Per-person edits:** The hiring dashboard shall let a user with `onboarding.manage` add, edit, reassign and remove tasks on one person's checklist without changing the template. A removed task shall be kept as Skipped with a reason, never deleted.
- **E08-REQ-26 — Task states:** A copied task shall be Open, Done or Skipped. Done and Skipped shall record who and when, and Skipped a reason.
- **E08-REQ-27 — Who can tick:** A staff task may be marked Done by its assignee or any user with `onboarding.manage`. A New hire task shall be marked Done only by the new hire's own submission, or by a user with `onboarding.manage` with a reason ("done on paper").
- **E08-REQ-28 — Onboarding section:** The Hired profile shall show an Onboarding section listing tasks by due date with assignee, state and overdue marking, and a readout "N of M done · Ready / Not ready".
- **E08-REQ-29 (OKR-4) — Ready:** The hiring dashboard shall show onboarding as Ready when every task due on or before the start date is Done or Skipped.
- **E08-REQ-30 — Cancel:** The hiring dashboard shall let a user with `onboarding.manage` cancel onboarding with a reason. That ends the welcome link and stops reminders. Tasks are kept.
- **E08-REQ-31 — Interviewers:** Interviewers shall see the Onboarding section read-only, and only on applications they can already view.
- **E08-REQ-32 — Export:** The candidate record export and the whole-system export shall include the onboarding, its tasks, its welcome details and the new hire's submissions (INV-7).
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).
- **E08-REQ-55 — Archived and held:** An archived application shall offer no onboarding actions. A legal hold shall not block onboarding.
- **E08-REQ-56 — Ended role:** Onboarding shall work whether the role is Open, On Hold, Filled or Closed.

## Invariants & Boundaries

- Binding invariants: `INV-7`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_onboarding_tasks.sql (new)`
- `src/hiring/schema.ts (onboarding_task)`
- `src/hiring/onboarding.ts (copy, due dates, Ready)`
- `src/hiring/purge.ts (APPLICATION_ROWS: add the new table, AD-E8-5; the guard test demands it)`
- `src/access/onboarding.ts`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/onboarding-section.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-tabs.tsx (one new section on Hired profiles)`
- `src/records/candidate-export.ts, src/records/system-export.ts (onboarding added)`
- `tests/integration/onboarding.test.ts (new)`
- `tests/e2e/onboarding.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-22 | Start date Mon 2 Feb, task day −7 | Due Mon 26 Jan | Integration |
| E08-REQ-23 | Role not working with minors | Minors-only task left out | Integration |
| E08-REQ-25 | Remove a task | Kept as Skipped with reason | Integration |
| E08-REQ-29 (OKR-4) | All tasks due by start Done or Skipped | Readout "Ready" | Integration |
| E08-REQ-32 | Export the candidate | Onboarding and tasks in the ZIP | Integration |

Verify: On the preview on an iPhone, start onboarding for a test hire, skip one task with a reason, tick the rest due before the start, and see "Ready".

### Safari and iPhone check (person, on the preview)

On the preview on an iPhone, start onboarding for a test hire, skip one task with a reason, tick the rest due before the start, and see "Ready".

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Story 1's start-date change now moves Open task due dates (E08-REQ-07).
- OKR-4 readout lives here; the bands were accepted on 2026-12-15 (D16).
