---
id: 1
type: story
title: "A clean Hired step"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-01, E08-REQ-02, E08-REQ-03, E08-REQ-04, E08-REQ-05, E08-REQ-06, E08-REQ-07, E08-REQ-08, E08-REQ-09, E08-REQ-54, E08-REQ-55, E08-REQ-56, E08-REQ-57, E08-REQ-58]
okrs: []
invariants: [INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: ["epic-ux-overhaul"]
refined: true
hitl: false
risk: high
---

# A clean Hired step

## Description

Marking someone Hired asks for their start date, shows the works-with-minors check first, offers to close the role through its existing close-out, and warns if the person was hired before.

**Lane:** 0. **Size:** M. **Data:** Yes: new `onboarding` table (application_id unique, start_date, status, created_by, created_at) and history kinds `start_date_set`, `start_date_changed`. **Personal data:** Low: the start date.
**Screens:** Profile Move ▾ → Hired dialog; profile header.

## Requirements

- **E08-REQ-01 — Start date asked:** WHEN a user with `application.move` marks an application Hired, the hiring dashboard shall require a start date.
- **E08-REQ-02 — Start date range:** The hiring dashboard shall accept a start date from 30 days before today to 365 days after today, as a calendar date in the church's time zone.
- **E08-REQ-03 — Minors gate first:** The hiring dashboard shall show the works-with-minors check, where the role has one, before the start date. It shall still refuse Hired while the check is not Cleared (E06-REQ-26, unchanged).
- **E08-REQ-04 — Close this role:** The Hired dialog shall offer "Close this role", ticked by default. WHEN it is ticked, after Hired is saved the hiring dashboard shall open the role's existing Filled close-out, with its emailed-attachment count (OKR-3), the one decline reason for the other open applications, and its share-link revocation (E02-REQ-49, E03-REQ-20). The close-out keeps its own rules unchanged. Cancelling it leaves the candidate Hired and the role as it was.
- **E08-REQ-05 — Keep hiring:** WHEN "Close this role" is unticked, the hiring dashboard shall leave the role's status unchanged.
- **E08-REQ-06 — Repeat hire warning:** IF the person already has a Hired application for another role, THEN the hiring dashboard shall warn, naming that role and its hire date, and still allow Hired.
- **E08-REQ-07 — Change the start date:** The hiring dashboard shall let a user with `onboarding.manage` change a Hired application's start date, with a reason. History shall record the old and new dates. Unfinished due dates move with it.
- **E08-REQ-08 — Header:** The profile header of a Hired application shall read "Hired · starts {date}".
- **E08-REQ-09 — Recorded:** The hiring dashboard shall record the start date and every change to it in the application history and the access log (INV-9).
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).
- **E08-REQ-55 — Archived and held:** An archived application shall offer no onboarding actions. A legal hold shall not block onboarding.
- **E08-REQ-56 — Ended role:** Onboarding shall work whether the role is Open, On Hold, Filled or Closed.
- **E08-REQ-57 — No candidate messages changed:** This epic shall not change the decision batch, the 14-day flag or any E05 message rule. Hired applications remain outside the 14-day flag.
- **E08-REQ-58 — Copy:** No UI copy shall name a vendor or a real person. Fill-ins follow E05 (`{first name}`, `{role title}`, `{sender name}`), plus `{start date}` and `{welcome link}`.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `db/migrations/<next>_onboarding.sql (new)`
- `src/hiring/schema.ts (onboarding table, history kinds)`
- `src/hiring/model.ts (history kinds)`
- `src/hiring/onboarding.ts (new: start date rules)`
- `src/hiring/purge.ts (APPLICATION_ROWS: add the new table, AD-E8-5; the guard test demands it)`
- `src/hiring/moves.ts (hire path only)`
- `src/access/moves.ts (hire path only)`
- `src/access/onboarding.ts (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx (Hired dialog)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/hired-dialog.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-header.tsx ("Hired · starts {date}" only)`
- `tests/integration/onboarding-hire.test.ts (new)`
- `tests/e2e/onboarding.spec.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-01 | Mark Hired with no start date | Refused: "Enter the start date." | Integration |
| E08-REQ-03 | Minors role, check Submitted | Hired refused, unchanged message | Integration |
| E08-REQ-04 | Close this role ticked | Hired saved; Filled close-out opens; cancel leaves role Open | e2e |
| E08-REQ-06 | Person hired for another role | Warning names that role; Hired allowed | Integration |
| E08-REQ-07 | Start date moved +7 days | History old/new; open task dates unchanged until story 4 exists | Integration |

Verify: On the preview on an iPhone, mark a test candidate Hired with a start date, untick Close this role, and see "Hired · starts …" in the header; on a second role, leave it ticked and finish the Filled close-out.

### Safari and iPhone check (person, on the preview)

On the preview on an iPhone, mark a test candidate Hired with a start date, untick Close this role, and see "Hired · starts …" in the header; on a second role, leave it ticked and finish the Filled close-out.

## References

- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md
- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Assumption: until story 4 exists, E08-REQ-07's "unfinished due dates move with it" has nothing to move; story 4 adds that.
- The Filled close-out is reused as it is (E02-REQ-49, E03-REQ-20); this story only opens it after Hired.
