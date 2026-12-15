---
title: 'Daily purge'
type: feature
ticket: '7'
created: '2026-12-15'
status: built
baseline_revision: 'a24c6de3f636d181499195eb5dfe7ac5b2a0a9a8'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: true
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/tickets/story-daily-purge.md, docs/brand/DESIGN.md]
warnings: [oversized]
deferred: []
---

<intent-contract>

## Intent

**Traces:** E06-REQ-11, E06-REQ-12, E06-REQ-13, E06-REQ-14, E06-REQ-15a; INV-6, INV-9

**Problem:** Records past their purge date are kept forever: nothing deletes them, their files, or dead applicant links.

**Approach:** A daily cron posts `/internal/purge` with a `purge` job token. The job (system actor `purge`) selects due, unheld applications with 6.6's SQL, purges each in its own transaction after locking role, person and application and re-checking, queues stored files in `storage_deletion`, deletes them after commit (retrying failures next run), prunes dead applicant links, and records a `purge_run` row shown on /records.

## Boundaries & Constraints

**Always:** INV-6, INV-9. Reuse `effectivePurgeDateSql`/`isHeldSql` against the unaliased `application`/`role` tables only. One `record.purged` per application, details ids + per-table counts only. Logs: counts and `errorFields` only. Audit log never touched. Roles and role setups kept.

**Never:** export (6.8, 6.9); build story 6.11 (only expose its reusable deletes); change the text sweep, retention clock or event names; ON DELETE CASCADE.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E06-REQ-11 | Before start | now 2027-01-31 | nothing deleted, no run row/event | — |
| E06-REQ-12 | Due | closed 2025, now 2027-03-01, rows in every table | no row with its id anywhere; `record.purged` counts | — |
| E06-REQ-11 | Held | active person or role hold | kept | — |
| E06-REQ-11 | Hold meanwhile | hold committed after selection / in flight | kept (lock + re-check) | skipped count |
| E06-REQ-13 | Other app | person has live application | person, that app's docs kept | — |
| E06-REQ-15a | File delete fails | store throws once | row stays, attempts 1, code; next run deletes | — |
| INV-9 | Bad token | missing/wrong job/expired | 404 | nothing runs |

</intent-contract>

## Code Map

- `src/hiring/retention.ts` -- reuse `effectivePurgeDateSql`, `isHeldSql`, `PURGE_STARTS_ON`; add a comment that both need the unaliased tables.
- `src/hiring/schema.ts` -- add `storageDeletion` (key PK, check `^[a-z]+/[0-9a-f-]{36}$`), `purgeRun` (counts).
- `src/hiring/purge.ts` (new) -- `dueForPurgeTx`, reusable `deleteApplicationDataTx` / `deletePersonIfEmptyTx` / `deleteEndedRoleShareLinksTx` (story 6.11 reuses them), `purgeApplicationTx` (lock + re-check + those), `pruneApplicantLinksTx`, queue tx helpers, `PURGE_HANDLED_TABLES`.
- `src/access/purge.ts` (new) -- `runDailyPurge(now)`: orchestration, file deletes through `getFileStore()`, events, summary log; `lastPurgeRunTx` for /records.
- `src/access/index.ts` -- `SystemActor.job` adds `purge`; `RETENTION_JOB_ACTOR`.
- `src/core/job-token.ts` -- `jobs` adds `purge`.
- `app/internal/purge/route.ts` (new) -- copy of text-sweep route pattern.
- `worker.ts` -- `PURGE_CRON`, `PURGE_URL`; dispatch on `controller.cron`; anything else runs the text sweep (existing tests pass `{}`).
- `wrangler.jsonc` -- add `"17 8 * * *"` to both `triggers.crons`.
- `src/access/records.ts`, `app/(staff)/records/page.tsx` -- `lastRun` and `filesPending` card.
- `db/migrations/0026_purge.sql` + meta -- generated, renamed, GRANTs as 0022 (after main's 0023 and 6.6's 0024).
- `tests/integration/helpers.ts` -- add new tables to `resetDatabase`.
- Read-only: `src/platform/files.ts` (`memoryFileStore`, `setFileStoreForTests`), `src/hiring/model.ts` (`APPLICANT_LINK_DAYS_AFTER_OUTCOME`), `src/hiring/legal-holds.ts` (`placeHoldTx` locks target `FOR UPDATE`).

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/schema.ts`, migration 0024 -- tables, generate, rename, journal, grants.
- [x] `src/hiring/purge.ts` -- domain tx functions.
- [x] `src/access/index.ts`, `src/core/job-token.ts`, `src/access/purge.ts` -- system job.
- [x] `app/internal/purge/route.ts`, `worker.ts`, `wrangler.jsonc` -- schedule.
- [x] `src/access/records.ts`, records page -- last run card.
- [x] `tests/integration/purge.test.ts` -- matrix rows, guard test, exact-query held test, two-connection hold test, route 404; `worker-entry.test.ts` purge cron case.
- [x] `README.md` -- purge lines in Retention.

**Acceptance Criteria:**
- E06-REQ-14: WHEN the purge runs, the audit log shall gain one `record.purged` per purged application with `actor: "system"`, ids and counts, and no audit event shall be removed.
- E06-REQ-11: WHEN a cron fires with `17 8 * * *`, the Worker shall POST `/internal/purge` with a valid `purge` token; any other cron runs the text sweep.
- WHEN /records is opened after a run, it shall show the run date, applications purged and files pending.
- Guard: WHEN a table references application/person/document/share_link (transitively) and is not in `PURGE_HANDLED_TABLES`, the guard test shall fail.

## Implementation Notes

- No subagent tool in this headless session: implementation ran in the orchestrating agent (as in 6.6); recorded as a workflow deviation.
- Mid-build the coordinator merged #55 (0023 committee tables) and renumbered 6.6 to 0024: merged origin/claude/epic-6-story-6-retention and origin/main, regenerated this migration as `0026_purge.sql` (drizzle named the snapshot `0023_snapshot.json`; restored that from git and saved the new one as `0025_snapshot.json`, prevId = 0024's id; journal `when` later than every entry; `drizzle-kit generate` reports no changes).
- The guard test failed on `committee_feedback` and `application_vote` after the merge, as designed; both now go with the application.
- Coordinator request: the core is reusable for story 6.11 (`deleteApplicationDataTx`, `deletePersonIfEmptyTx`, `deleteEndedRoleShareLinksTx`); the purge wraps them with the lock, due/held re-check and `record.purged`.
- The system actor constant is `RETENTION_JOB_ACTOR` (job `purge`): `audit-permanent.test.ts` forbids exported names matching /purge|delete/ in the access layer.
- Mutation checks: removing the role lock fails the in-flight-hold test; removing the re-check fails both hold-meanwhile tests.
- Epic 4 retro A4 (coordinator): checked the live schema after merging main (#53/#54): every Epic 4 table is covered (applicant_link, candidate_step, step_submission, application_form_answer, assessment_result; acknowledgments are `message` rows). There is no applicant session table (applicants use links). Step uploads and assessment report files are `document` rows (attachDocumentTx, `documents/<uuid>` via storageKeyFor), so their keys are queued with the documents; no other code writes to the file store.
- Branch squashed onto origin/main (which now contains 6.6) as one commit.

## Plan Change Log

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 4 findings — high 0, medium 1, low 2, false 1, maybe-false 0
- findings:
  - `[medium]` `[patch]` Share links (viewer names) of a Filled/Closed role that never had an application were never deleted — added `endedEmptyRolesWithLinksTx` + `purgeEndedRoleShareLinksTx` (role lock, hold re-check) to the daily run, event `share_link.purged` (ids, counts); test added.
  - `[low]` `[patch]` /records last-run line was checked only at the access layer, not on the page — added `last-purge` / `files-pending` assertions to `tests/e2e/records.spec.ts` (passes).
  - `[low]` `[reject]` An application added for a person at the instant the purge deletes them waits on the person lock, then fails its FK — 2 AM, only for records past retention; a retry creates a fresh person; a fix would add retry logic.
  - `[false]` `[reject]` `pruneApplicantLinksTx` nests `applicant_link` in its own delete subquery, so `isHeldSql`/column refs could bind to the outer row — Postgres binds to the innermost scope, `isHeldSql` names the joined unaliased `application`; the prune test keeps the held and live links and deletes only the dead ones.
- Quick lens ran in-session (no subagent tool), see Implementation Notes.

### 2026-12-15 — Full review (orchestrator)
- verdicts: 7 findings — high 0, medium 3, low 4, false 0, maybe-false 0 (no data-loss bugs found)
- findings:
  - `[medium]` `[patch]` Selection took the oldest 500, so applications that keep failing could fill every batch — new `purge_failure` table (0026; no foreign key, since it is purge bookkeeping and story 6.8's export guard follows foreign keys): a failure is recorded with its error code and the selection skips it for `PURGE_RETRY_DAYS` (7); the row goes with the application. The run now takes batch after batch (200) within a 5-minute budget. Test: a blocked oldest application fails, the others go in later batches, it is skipped the next day, retried a week later, purged once unblocked.
  - `[medium]` `[patch]` /records hid failed and skipped counts — the last-run line now says "N couldn't be purged; they'll be tried again in 7 days" and "N left alone because a legal hold or a change came in during the run".
  - `[medium]` `[patch]` The file queue drained only 500 a day, oldest first — it now loops in batches until empty or a 10-minute total budget, ordered by attempts then age, each key tried once per run. Test with a repeatedly failing oldest key.
  - `[low]` `[patch]` One bad role stopped the share-link sweep — each role has its own try/catch.
  - `[low]` `[patch]` Lock order person→application could deadlock with updateApplicantTx (application→person) — the purge now locks role, application, person: the same orders moves (role, application), adding a candidate (role, person) and updateApplicantTx (application, person) take.
  - `[low]` `[patch]` deleteEndedRoleShareLinksTx did not check a role hold — it now returns nothing deleted while an active role hold exists (signature unchanged). Test added.
  - `[low]` `[patch]` PURGE_CRON could drift from wrangler.jsonc — `jobForCron` and `TEXT_SWEEP_CRON` exported; a test reads both cron lists and checks that each is dispatched and both jobs are present.
- Migration renumbered to `0026_purge.sql` after main's `0025_vote_entered_after_hire` (#73); snapshot `0026_snapshot.json` (prevId = 0025's id), `0024_snapshot.json` restored after drizzle overwrote it; `drizzle-kit generate` reports no changes.

## Design Notes

- Lock order per application (after the full review): role, application, person `FOR UPDATE`, then re-run the due+unheld query. `placeHoldTx` locks its target `FOR UPDATE` and the hold insert's FK takes `KEY SHARE`, so an in-flight hold blocks the purge and is seen by the re-check (READ COMMITTED takes a fresh snapshot per statement). A deadlock or error rolls that application back; the next run retries.
- Delete order: share_link_application, application_history, note, candidate_writeup, committee_feedback, application_vote, applicant_link, message, logged_contact, safeguard_check, application_form_answer, step_submission, candidate_step, assessment_result, application_document, application; then documents of the purged app no longer referenced (document_text, document; keys queued); person-level when no application left: all remaining documents, released legal_hold, person; role-level when Filled/Closed and empty: share_link_viewer, share_link. An active person hold left would fail the FK and roll back (fail-safe).
- Each application list is table-driven so the guard test and the purge share one list.
- Applicant-link pruning skips held applications. A reopened application whose expired link was pruned gets a new link by "Email me my link again".
- Batches of 200 applications, repeated within a 5-minute budget; files in batches of 200 until the queue is empty or 10 minutes; a failed application is set aside 7 days (`purge_failure`).

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_67 npx vitest run` -- all pass
- `npx tsc --noEmit`, `npm run lint` -- clean
- `npx drizzle-kit generate` -- no changes
- e2e `tests/e2e/records.spec.ts` -- pass (page touched)

## Auto Run Result

Status: built

- Summary: daily cron `17 8 * * *` (production and preview) → `/internal/purge` (job token `purge`, 404 otherwise) → `runDailyPurge` as system job `purge`: nothing before 2027-02-01; due+unheld selection with 6.6's SQL; each application in its own transaction (role + person `FOR UPDATE`, re-check under lock, hold wins); children-first deletes; documents only it used; person, documents, released holds when none left; share links + viewers of ended empty roles; `storage_deletion` queue drained after commit with retry; applicant-link pruning; `purge_run` + `purge.ran`; `record.purged` per application (ids + per-table counts); /records shows last run and files pending. Reusable `deleteApplicationDataTx`, `deletePersonIfEmptyTx`, `deleteEndedRoleShareLinksTx` for story 6.11.
- Verification: `npx vitest run` 55 files / 814 tests passed; `npx tsc --noEmit` clean; `npm run lint` clean; `npx drizzle-kit generate` no changes; e2e records spec passed.
- Follow-up review recommended: true (deletes personal data: full code review before merge, per the ticket note).
- Residual risks: a concurrent application add for a person being purged fails once (rejected low).
