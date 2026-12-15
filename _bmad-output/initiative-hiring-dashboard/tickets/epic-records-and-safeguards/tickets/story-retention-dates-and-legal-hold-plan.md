---
title: 'Retention dates and legal hold'
type: feature
ticket: '6'
created: '2026-12-15'
status: done
baseline_revision: '76a307020195ebff22df54f0bd9ab447b7f7ff7b'
route: full
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** E06-REQ-01, E06-REQ-02, E06-REQ-03, E06-REQ-04, E06-REQ-05, E06-REQ-06, E06-REQ-07, E06-REQ-08, E06-REQ-09, E06-REQ-10, E06-REQ-15; INV-1, INV-6, INV-9

**Problem:** Nobody can see when an applicant's record falls due for purge, and there is no way to pause retention for a dispute. Story 6.7's purge needs one tested clock and one hold check to build on.

**Approach:** A pure retention module (one period constant, `PURGE_STARTS_ON` floor, TS clock plus the same rule as Drizzle SQL), a `legal_hold` table with place/release through `withAccess`, a Records card on the profile, a Records card on the role Setup tab, and a `/records` page with holds and the 30-day due list.

## Boundaries & Constraints

**Always:** INV-1 (all reads/changes through `src/access/` `withAccess`), INV-6, INV-9 (one event per place/release/view; details ids, enums, counts only; the hold reason never in audit details or logs). Hold reason 1–1000 chars, stored only in `legal_hold`. Released holds keep their row.

**Never:** delete any data (purge is story 6.7); export (6.8); change role status rules or existing event names; put applicant data in logs.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E06-REQ-03 | Role closed | outcome set, role closed, closed_at 2027-03-10 | purge 2028-03-10 | — |
| E06-REQ-05 | Reopened | role open, closed_at null, origin added | no date, "Kept while the role is open" | — |
| E06-REQ-04 | Imported | origin imported, decided 2020-01-05, role open | purge 2021-01-05, effective 2027-02-01 | — |
| E06-REQ-05 | No outcome | outcome null, role closed | no date, "No purge date: no decision yet" | — |
| E06-REQ-10 | Blank reason | reason "  " | refused, `fields.reason` | no row, no allowed event |
| INV-9 | Interviewer | place/release/open /records | refused | refused event recorded |
| E06-REQ-08 | Held | active hold on person or role | excluded from due list, "On legal hold" | — |

</intent-contract>

## Code Map

- `src/hiring/schema.ts` -- add `legalHold` table (check exactly one of person_id/role_id; partial unique indexes on active person and active role holds).
- `src/hiring/retention.ts` (new) -- constants, `retentionStart`, `purgeDate`, `effectivePurgeDate`, `retentionState`; SQL `retentionStartSql`, `purgeDateSql`, `effectivePurgeDateSql`, `isHeldSql`; `heldApplicationIdsTx`, `dueApplicationsTx`, `applicationRetentionRowsTx`.
- `src/hiring/legal-holds.ts` (new) -- schemas and `placeHoldTx`, `releaseHoldTx`, `listActiveHoldsTx`, `holdsCoveringApplicationTx`, `activeRoleHoldTx`.
- `src/access/records.ts` (new) -- `placeLegalHold`, `releaseLegalHold`, `getRecordsPage`, `getRoleHold`; pattern of `src/access/share-links.ts` (`permissionFirst`, `hiringResult`).
- `src/access/candidates.ts` `getApplication` -- add `records` (retention state + covering holds; reason only for `record.manage`) and `onHold` to event details.
- `app/(staff)/records/page.tsx`, `actions.ts`, `hold-controls.tsx` (new) -- page, server actions, Place/Release dialogs (reuse `Dialog`, `primaryButton`, `FieldError` from `app/(staff)/roles/ui.tsx`).
- `app/(staff)/roles/[roleId]/applications/[applicationId]/records-card.tsx` (new) + `page.tsx` -- Records card in the left column.
- `app/(staff)/roles/[roleId]/setup/page.tsx` -- Records card for `record.manage`.
- `app/(staff)/layout.tsx` -- "Records" nav link for `record.manage`.
- `app/(staff)/format.ts` -- `formatUtcDay` (purge dates are UTC calendar days).
- `db/migrations/0024_legal_hold.sql` -- generated; default privileges from 0009 grant `hiring_app` DML.
- `tests/integration/helpers.ts` -- add `legal_hold` to `resetDatabase()`.

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/schema.ts`, migration 0023 -- table, generate, rename, fix journal/snapshot.
- [x] `src/hiring/retention.ts` -- clock + SQL helpers.
- [x] `src/hiring/legal-holds.ts` -- hold operations.
- [x] `src/access/records.ts`, `src/access/candidates.ts` -- gated operations.
- [x] UI: records page, actions, hold controls, profile card, setup card, nav.
- [x] `README.md` -- Retention section.
- [x] `tests/integration/retention.test.ts` (unit + TS=SQL), `tests/integration/legal-holds.test.ts`, `tests/e2e/records.spec.ts`.

**Acceptance Criteria:**
- E06-REQ-02: WHEN a hiring manager opens /records, the page shall show "1 year — pending confirmation by the church's employment lawyer" and the purge start date.
- E06-REQ-15: WHEN an unheld application's effective purge date is within 30 days or past, /records shall list it with candidate, role and date.
- E06-REQ-06: WHEN staff open a profile, the Records card shall show the state per the matrix.
- E06-REQ-07/09: WHEN a hold is placed then released, /records shall list then drop it and the row keeps released_by/at.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all records and hold checks passed on main 95096fb; migration 0024_legal_hold applied by CI run 49538724738.

- No subagent tool was available in this headless session, so the implementation and the quick review lens ran in the orchestrating agent itself (inspection of the full diff against the plan); recorded as a workflow deviation.
- Main moved twice during the build (0019_candidate_steps, story 6.1); merged both. Migration regenerated after the merge so `meta/0023_snapshot.json` chains to `0019_snapshot.json` (prevId) and holds the step tables; journal idx 22, `when` later than every entry; `drizzle-kit generate` reports no changes.
- The profile's retention state uses the TS clock on the SQL row (`applicationRetentionRowsTx` + `retentionState`); the due list uses the SQL; `tests/integration/retention.test.ts` checks they agree on a seeded mix.
- Purge dates are shown as UTC calendar days (`formatUtcDay`), since `PURGE_STARTS_ON` is UTC midnight and would read Jan 31 in Central time.
- `SavedMessage` added to `/records` and the role Setup tab so hold place/release announce like other changes.
- Local e2e: Playwright 1.66 expects chromium 1259 while /opt/pw-browsers holds 1243; ran with `PLAYWRIGHT_BROWSERS_PATH` pointing at a scratch dir of symlinks to the 1243 builds (no install).

## Plan Change Log

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 0 findings — high 0, medium 0, low 0, false 0, maybe-false 0
- findings: none. Quick lens (run in-session, see Implementation Notes) checked every AC and matrix row against the diff: audit details hold ids/scope/counts only (reason asserted absent from the log in tests); every read and change goes through `withAccess`; interviewer refusals recorded for place, release, /records and the role hold read; SQL and TS clocks agree; NULL purge dates never floored by GREATEST.

## Design Notes

- Year arithmetic: SQL `((start at time zone 'UTC') + interval 'N years') at time zone 'UTC'`; TS clamps Feb 29 to Feb 28 so both agree. `GREATEST` ignores NULL in Postgres, so the effective date is wrapped in `CASE WHEN purge IS NULL`.
- Duplicate active hold on the same candidate/role is refused ("already on legal hold") via partial unique index, so release is unambiguous.
- Held applications are excluded from the due list; their state shows on the profile and the hold on /records.

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_66 npx vitest run` -- all pass
- `npx tsc --noEmit` and `npm run lint` -- clean
- `npx drizzle-kit generate` -- no changes
- `flock … npx playwright test tests/e2e/records.spec.ts --trace off` -- pass

## Auto Run Result

Status: built

- Summary: retention module (one 1-year placeholder period, PURGE_STARTS_ON 2027-02-01, TS clock plus SQL twin), `legal_hold` table (migration 0023), place/release holds through the access layer with `legal_hold.placed`/`released` events, a Records card on the profile, a role hold card on the Setup tab, a `/records` page (period with pending-lawyer note, purge start, active holds, 30-day due list) with `records.viewed`, README Retention section.
- Files: `src/hiring/retention.ts`, `src/hiring/legal-holds.ts`, `src/hiring/schema.ts` (table), `src/access/records.ts`, `src/access/candidates.ts` (profile records + `onHold`), `app/(staff)/records/{page,actions,hold-controls}`, profile `records-card.tsx` + page, Setup page, staff nav, `format.ts` (`formatUtcDay`), migration 0023 + snapshot + journal, tests (`retention.test.ts`, `legal-holds.test.ts`, `e2e/records.spec.ts`, helpers reset), README.
- Review: 0 findings; no patches, no deferrals, nothing rejected.
- Follow-up review recommended: false (no patched entries).
- Verification: `npx vitest run` 49 files / 701 tests passed; `npx tsc --noEmit` clean; `npm run lint` clean; `npx drizzle-kit generate` no changes; e2e records, profile and roles specs passed.
- Residual risks: an application with no outcome in a Filled/Closed role (possible only for imports without an outcome) has no purge date by rule E06-REQ-05; story 6.7 must use `effectivePurgeDateSql` and `isHeldSql` (or `heldApplicationIdsTx`) and re-check the hold inside its delete transaction.

### Independent quick review (orchestrator, 2026-12-15)

No important findings: SQL and TS clock agree (UTC, leap day, NULLs, reopened roles, imports always have decided_at by CHECK), held applications never due, concurrent holds serialized, hold reasons nulled server-side for viewers without record.manage and never in audit details.

- [nit] [handed to 6.7] `isHeldSql` references the unaliased `application` table; the 6.7 builder was told to use it only unaliased or parameterize it, and to test the purge's exact query.
- [nit] [patched] The profile card said "Purged after this date"; it now says "Purged on or soon after this date", since the purge runs during that day.
- [nit] [patched] Test added: SQL dates equal the TS clock under session time zones America/Chicago and Pacific/Kiritimati.
- [nit] [deferred] Purge dates show the UTC day (can read one day later than Central time); harmless, conservative.
- [nit] [deferred] No concurrent-hold test (the unique partial index backstop is in place); candidate holds on /records are not linked to the profile.
- 2026-12-15: renumbered to 0024_legal_hold after #55 took 0023 (same SQL; journal when later than 0023; snapshot chains 0023 → 0024).
