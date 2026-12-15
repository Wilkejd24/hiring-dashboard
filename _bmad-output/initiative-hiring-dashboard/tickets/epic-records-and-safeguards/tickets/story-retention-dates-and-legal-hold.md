---
id: 6
type: story
title: "Retention dates and legal hold"
parent: epic-records-and-safeguards
covers: [E06-REQ-01, E06-REQ-02, E06-REQ-03, E06-REQ-04, E06-REQ-05, E06-REQ-06, E06-REQ-07, E06-REQ-08, E06-REQ-09, E06-REQ-10, E06-REQ-15]
invariants: [INV-1, INV-6, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: medium
---

# Retention dates and legal hold

## Description

Each candidate profile shows when its application will be purged, and the hiring manager can place and release a legal hold on a candidate or a role, with a reason. A new Records page shows the retention period (1 year, pending the church's employment lawyer), the date the purge starts, the active holds, and the applications due for purge in the next 30 days or already past. Nothing is deleted in this story: the daily purge is story 6.7, which uses the clock and hold helpers built here.

## Requirements

Retention period and clock

- **E06-REQ-01 — One setting:** The hiring dashboard shall take the retention period from one constant, `RETENTION_PERIOD` in `src/hiring/retention.ts`, set to 1 year.
- **E06-REQ-02 — Pending legal confirmation:** WHILE the retention period is unconfirmed (PRD OQ-4), the Records page shall show "1 year — pending confirmation by the church's employment lawyer" beside the period.
- **E06-REQ-03 — Clock for applications:** WHEN an application has an outcome and its role is Filled or Closed, the hiring dashboard shall start its retention clock at the role's close date.
- **E06-REQ-04 — Clock for imports:** WHEN an imported application has an outcome, the hiring dashboard shall start its retention clock at its decision date.
- **E06-REQ-05 — No clock without outcome:** IF an application has no outcome, THEN the hiring dashboard shall give it no purge date.
- **E06-REQ-05 — No clock while the role is live:** IF an application was not imported and its role is not Filled or Closed, THEN the hiring dashboard shall give it no purge date.
- **E06-REQ-05 — Reopen clears the clock:** WHEN a Closed role is reopened, the hiring dashboard shall clear the purge date of its applications that were not imported.
- **Purge start floor:** The hiring dashboard shall show a purge date no earlier than `PURGE_STARTS_ON` (2027-02-01 UTC).
- **E06-REQ-06 — Purge date shown:** WHEN staff with `candidate.view` open a profile, the profile's Records card shall show "Kept until <date>", "On legal hold", "Kept while the role is open", or "No purge date: no decision yet".

Legal hold

- **E06-REQ-07 — Place a hold:** WHEN a user with `record.manage` places a legal hold on a candidate or a role with a reason, the hiring dashboard shall record the scope, who, when and the reason.
- **E06-REQ-07 — Reason stays out of the log:** WHEN a hold is placed or released, the hiring dashboard shall write one `legal_hold.placed` or `legal_hold.released` audit event holding ids and the scope only.
- **E06-REQ-08 — Hold covers applications:** WHILE an active hold covers an application, through its candidate or its role, the hiring dashboard shall show it "On legal hold" and exclude it from the due list.
- **E06-REQ-08 — Purge helper:** The hiring module shall export one SQL helper naming held applications, for story 6.7's purge to skip.
- **E06-REQ-09 — Release a hold:** WHEN a user with `record.manage` releases a hold, the hiring dashboard shall record who and when and keep the hold's row.
- **E06-REQ-10 — Hold reason required:** IF a hold is placed without a reason, THEN the hiring dashboard shall refuse it and name the reason field.
- **Hold refused:** IF a user without `record.manage` places or releases a hold, THEN the hiring dashboard shall refuse it and record the refusal.

Records page

- **E06-REQ-15 — Notice before purge:** The Records page shall list applications whose effective purge date falls within the next 30 days or has passed, with candidate, role and date.
- **Active holds listed:** The Records page shall list active holds with their scope, reason, who placed them and since when.
- **Records page refused:** IF a user without `record.manage` opens the Records page, THEN the hiring dashboard shall show the refused page and record the refusal.
- **Records page recorded:** WHEN the Records page is viewed, the hiring dashboard shall write one `records.viewed` audit event with counts only.

## Invariants & Boundaries

- Binding invariants: `INV-1` (every read and change through `src/access/` with `withAccess`), `INV-6` (kept one year), `INV-9` (every hold and view recorded, ids, enums and counts only).
- Nothing is deleted. The purge is story 6.7.
- The hold reason is stored only in `legal_hold`, never in the audit log or server logs.
- Must not change: existing audit event names; `withAccess` signatures; role status rules.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Filled/Closed clock | Decided application, role Closed 2027-03-10 | Purge date 2028-03-10 | Unit test |
| Reopened | Role reopened (closed_at null) | No purge date | Unit test |
| Imported | Imported, decided 2020-01-05, role Open | Purge 2021-01-05, shown 2027-02-01 | Unit test |
| No outcome | No outcome, role Closed | No purge date | Unit test |
| TS = SQL | Seeded mix of applications | SQL due list matches TS computation | Integration test |
| Place / release | HM places then releases candidate hold | Row with who/when/reason, released fields set; `legal_hold.placed`/`released` with ids and scope only | Integration test |
| Reason required | Blank reason | Refused, `fields.reason` set, no row | Integration test |
| Interviewer | Interviewer places, releases, opens /records | Refused, refusal recorded | Integration test + e2e |
| Due list | Due, held and not-due applications | Due one listed, held one excluded | Integration test |
| Records page + card | HM opens /records and a profile | Period with pending note, purge start, hold listed, due list; card shows "Kept until"/"On legal hold" | E2E |

Verify: `npx vitest run`, `npx tsc --noEmit`, `npm run lint` pass; `tests/e2e/records.spec.ts` passes.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, AD-4, AD-8
- design — docs/brand/DESIGN.md (App typography, Interactive states)

## Notes

- Decision: 2026-12-15 (BMad HQ) `PURGE_STARTS_ON` = 2027-02-01: no purge runs before it, so the hiring manager has about 30 days to review what is due, export or place holds.
- Decision: 2026-12-15 (builder) role holds sit on the role's Setup tab in a "Records" card; candidate holds on the profile's Records card.
- Decision: 2026-12-15 (builder) held applications are excluded from the due list; the profile shows "On legal hold", and the Records page lists the hold itself.
