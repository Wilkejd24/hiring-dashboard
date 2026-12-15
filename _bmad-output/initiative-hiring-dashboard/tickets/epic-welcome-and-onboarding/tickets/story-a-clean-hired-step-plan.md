---
title: 'A clean Hired step (8.1)'
type: feature
ticket: story-a-clean-hired-step
created: '2026-12-15'
status: in-progress
baseline_revision: '3a0401f'
route: full
route_source: auto
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding/arch-epic-welcome-and-onboarding.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E08-REQ-01..09, E08-REQ-54..58, INV-9

**Problem:** Hired is a one-line reason dialog. Onboarding needs a start date, the minors check shown first, an optional hand-off to the Filled close-out, and a repeat-hire warning.

**Approach:** A new Hired dialog (start date, minors check, Close this role, repeat-hire warning) replaces Record hire's reason dialog. `setOutcomeTx` writes the `onboarding` row in the Hired transaction (AD-E8-1). The close-out is the existing dialog, opened by the client after Hired commits (AD-E8-8).

## Boundaries & Constraints

**Always:** INV-9 (access events carry ids, enums, counts only; history carries old/new dates, never free text beyond the reason). Every read/write through `src/access/*`. Hired is final. The minors gate message is unchanged.

**Never:** call `changeRoleStatusTx` from the hire action. Touch the 14-day flag, decision batch or E05 rules. Touch `candidate-list.tsx`, `roles/page.tsx`, `src/access/candidates.ts` (Epic 9). Build task copying/templates (8.3, 8.4).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error |
|----|----------|---------------|----------|-------|
| E08-REQ-01 | No start date | Hired with empty date | Refused "Enter the start date." | field error `startDate` |
| E08-REQ-02 | Range | today-30 .. today+365 (church tz) ok; outside refused | refused with range message | field error |
| E08-REQ-03 | Minors, check Submitted | Hired | refused with the unchanged safeguards message | `safeguards_incomplete` |
| E08-REQ-06 | Hired before elsewhere | person has Hired application for another role | prep returns that role + date; Hired still allowed | none |
| E08-REQ-07 | Change date +7 | Hired, with reason | `onboarding.start_date` moved; history old/new; event `onboarding.start_date_changed {applicationId, daysMoved}` | not hired → refused; no reason → refused |
| E08-REQ-55 | Archived | archived application | change refused (archived) | existing archived error |
| E08-REQ-56 | Role Filled/Closed | Hired | works; no Close-this-role offered | none |

</frozen-after-approval>

## Code Map

- `src/hiring/moves.ts` `setOutcomeTx` — hire path takes `startDate`, inserts `onboarding` + `start_date_set` history.
- `src/access/moves.ts` `recordHire`/`setOutcome` — hire gets its own schema `{reason, startDate}`; event `application.hired` adds `startDate`.
- `src/hiring/onboarding.ts` (new) — schema, range, `changeStartDateTx`, `hirePrepTx`, `getOnboardingTx`.
- `src/access/onboarding.ts` (new) — `getHirePrep`, `changeStartDate`, `getStartDate`. Permission `application.move` for now (onboarding.manage arrives with 8.3, swap in 8.4).
- `src/hiring/schema.ts`, `model.ts` — table + history kinds. `purge.ts` — `APPLICATION_ROWS`.
- `app/(staff)/roles/actions.ts` — hire passes startDate; new `hirePrepAction`, `changeStartDateAction`.
- `hired-dialog.tsx` (new), `move-menu.tsx` (Record hire opens it), `status-menu.tsx` (export `StatusDialog` for reuse), `profile-header.tsx` (Change start date in ⋯ More), `page.tsx` header line, `history-card.tsx` labels.

## Tasks & Acceptance

**Execution:**
- [ ] migration `0029_onboarding.sql` + journal + snapshot
- [ ] schema/model/purge/onboarding/access layers
- [ ] actions + hired-dialog + move-menu + header + more-menu change date
- [ ] update existing tests that call recordHire; new `onboarding-hire.test.ts`, `onboarding.spec.ts`

**Acceptance Criteria:**
- E08-REQ-04: WHEN Close this role is ticked and Hired saved, the filled close-out opens; cancelling leaves candidate Hired and role as it was.
- E08-REQ-05: WHEN unticked, role status is unchanged.
- E08-REQ-08: the header of a Hired application reads "Hired · starts {date}".
- E08-REQ-09: start date and each change are in history and the access log.

## Implementation Notes

- Reason stays required on Hired (E02-REQ-48, unchanged).

## Plan Change Log

## Review Triage Log

## Verification

**Commands:**
- `npm run typecheck && npm run lint && npm test && npm run e2e` -- all pass (known sandbox noise: users-concurrent-demotion)
