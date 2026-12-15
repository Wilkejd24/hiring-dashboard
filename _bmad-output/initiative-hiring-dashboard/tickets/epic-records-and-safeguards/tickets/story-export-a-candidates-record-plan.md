---
title: "Export a candidate's record"
type: feature
ticket: 8
created: '2026-12-15'
status: done
baseline_revision: 'a24c6de3f636d181499195eb5dfe7ac5b2a0a9a8'
route: full
route_source: pinned
risk: high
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

**Traces:** E06-REQ-16, E06-REQ-17, E06-REQ-19, E06-REQ-20, E06-REQ-21; INV-1, INV-7, INV-9

**Problem:** The church cannot take one candidate's record out of the app: no export exists, so a subject request or a dispute means copying screens by hand (INV-7).

**Approach:** A staff GET route streams a ZIP (fflate's streaming `Zip`) built by a pure records module: `README.txt`, each document's stored bytes under `documents/<id>-<safe name>`, then `record.json`. All database reads happen in one `withAccess` transaction (`record.manage`, event `record.exported` with counts); file bytes are streamed from the file store one document at a time after that commit.

## Boundaries & Constraints

**Always:** INV-1 (reads through `src/access/exports.ts` with `withAccess`; permission checked before input, refusals recorded). INV-7 (every row of every table reaching `application`/`person` is in the JSON). INV-9 (one `record.exported` event, details `{scope, personId, applicationCount, documentCount}` only; logs use `errorFields`, never names or file names). Dates ISO UTC. Never the applicant link token hash, share-link token hash, or generated `search` vectors.

**Never:** No audit events in the export. No migration. No whole-system export (story 6.9) and no purge (6.7). Never buffer all documents in memory. No reference to `committee_feedback`/`application_vote` (PR #55): the guard test catches them.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E06-REQ-16 | HM exports | person with 2 applications, 3 documents | 200, `application/zip`, attachment `candidate-<last8>-<date>.zip`, no-store, noindex | — |
| E06-REQ-16 | unknown / malformed id | random uuid, `abc` | 404, no event | — |
| E06-REQ-21 | interviewer | any id | 403, one refused `record.exported` | nothing read |
| E06-REQ-16 | no session / cross-site | no cookie; `sec-fetch-site: cross-site` | 401; 403, nothing read | — |
| E06-REQ-17 | two candidates | rows in every table for A and B | A's JSON has every A row, no B id anywhere | — |
| E06-REQ-19 | removed document, odd name | `removed_at` set; name `../a:b?.pdf` | listed `removed: true`; path `documents/<id>-.._a_b_.pdf`-style, no slash | — |
| E06-REQ-19 | stored file missing | store has no object | `fileMissing: true`, ZIP completes | — |
| E06-REQ-20 | export | — | exactly one allowed event with counts | — |

</intent-contract>

## Code Map

- `src/access/index.ts` -- `withAccess`, `assertAccess`, `AccessRefusedError`; reuse as is.
- `src/access/records.ts`, `src/access/roles.ts` (`permissionFirst`, `hiringResult`) -- style for a records gate.
- `src/core/schema.ts`, `src/hiring/schema.ts`, `src/comms/schema.ts` -- all tables; applicant tables: person, document, document_text, application, application_history, note, application_document, applicant_link, candidate_writeup, application_form_answer, candidate_step, step_submission, assessment_result, share_link_application, legal_hold, safeguard_check, message, logged_contact.
- `src/hiring/setup-definition.ts` (`stageLabel`) and `src/hiring/candidates.ts` (`versionsOf`, `currentByRole`) -- stage names.
- `src/hiring/retention.ts` (`RETENTION_PERIOD_LABEL`) -- README retention note.
- `src/platform/files.ts` (`getFileStore`, `memoryFileStore`, `setFileStoreForTests`) -- bytes; `src/http/content-disposition.ts` -- header; `src/identity/session.ts` (`staffSessionFrom`) -- session in a route.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/records-card.tsx` -- add the button; `app/(staff)/records/page.tsx` -- explanation.
- `eslint.config.mjs` -- add `src/records/**` to the domain modules that may not import `src/access`.
- `tests/integration/helpers.ts` (`resetDatabase`, `actorFor`, `addUser`, `auditEvents`), `tests/e2e/records.spec.ts` -- patterns.

## Tasks & Acceptance

**Execution:**
- [x] `src/core/zip-stream.ts` -- `zipStream(entries: AsyncIterable<ZipInput>): ReadableStream<Uint8Array>` on fflate `Zip`, pull-driven (one input chunk per pull); `ZipDeflate` for text, `ZipPassThrough` for files; `safeZipName()` -- pure, platform-free.
- [x] `src/records/candidate-export.ts` -- `CANDIDATE_EXPORT_TABLES` (the drizzle tables read), `candidateRecordTx(tx, personId)` returning the record or null, `candidateZipEntries(record, meta, openFile, prefix)` yielding README, documents, record.json; staff names via a user-FK map from `getTableConfig`.
- [x] `src/access/exports.ts` -- `exportCandidate(actor, personId, now)`: permissionFirst → uuid check → `withAccess` (`record.manage`, `record.exported`, record `{type: "person", id}`, details counts) → `{ok, fileName, body}`.
- [x] `app/(staff)/records/export/candidates/[personId]/route.ts` -- GET: cross-site 403, session 401, map results to 403/404/200 with headers.
- [x] `records-card.tsx`, `records/page.tsx` -- "Download record (ZIP)" link (download attribute) for `record.manage`; short explanation on /records.
- [x] `eslint.config.mjs` -- `src/records/**` in the domain rule.
- [x] `tests/integration/candidate-export.test.ts` -- seed every table for A and B; assertions in the matrix; guard test from `pg_constraint` (transitive closure from `application` and `person`) against `CANDIDATE_EXPORT_TABLES`; route-level 401/403/404/headers.
- [x] `tests/e2e/export.spec.ts` -- HM clicks the button; download's suggested file name ends `.zip`.

**Acceptance Criteria:**
- E06-REQ-17: WHEN a new table referencing `application` or `person` is added without export coverage, the guard test shall fail.
- E06-REQ-19: WHEN the ZIP is opened, each document's bytes shall equal the bytes uploaded.
- INV-9: WHEN an export runs, the audit details shall hold only ids, enum values and counts.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all export checks passed (candidate ZIP downloaded and opened in Finder); merged as #71 (7c789fa).

- No subagent tool exists in this session: implementation and the Quick review lens ran inline (deviation from the workflow's subagent rule; recorded, not halted, because the caller required the work done headless).
- Files: `src/core/zip-stream.ts` (pull-driven fflate Zip + `safeZipName`), `src/records/candidate-export.ts` (tables list, `candidateRecordTx`, `candidateZipEntries`, README, zip name), `src/access/exports.ts` (`exportCandidate`, `storedFileOpener`), `src/http/same-origin.ts` (`isSameSiteNavigation`), route `app/(staff)/records/export/candidates/[personId]/route.ts`, `app/(staff)/records/export-link.tsx`, Records card and Records page, `eslint.config.mjs` (`src/records/**` may not import access), tests `tests/integration/candidate-export.test.ts`, `tests/e2e/export.spec.ts`.
- Queries inside the export transaction run one at a time (a `Promise.all` triggered pg's concurrent-query deprecation on one connection).
- A refused request with a malformed id records `recordId: null` (never caller text in the audit log).
- Guard test mutation-checked: dropping `logged_contact` from the list fails it.
- After merging main (#55, Epic 3) and the renumbered 6.6, `committee_feedback` and `application_vote` are exported per application (`committeeFeedback`, `votes`) and seeded in the test; the plan's Never line about them is superseded by the coordinator's instruction (2026-12-15).

## Plan Change Log

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 4 findings — high 0, medium 0, low 3, false 1, maybe-false 0
- findings:
  - `[low]` `[patch]` The export link carried `download`, so an ended session (401) or refusal would be saved as a file named like the ZIP instead of shown — removed `download`; the attachment header still makes a ZIP download.
  - `[low]` `[reject]` `candidateRecordTx` lists the tables for staff-name lookup separately from the reads; a new table left out of that list gets null names — names only, the rows still export, and the guard plus row test cover completeness.
  - `[low]` `[reject]` `candidateZipEntries` mutates the record's document entries (`fileMissing`), so one record cannot feed two ZIPs — no caller reuses a record; 6.9 reads each candidate afresh.
  - `[false]` `[reject]` A role hold in A's export could leak another candidate's data — the hold row names the role only; the test shows B's role-3 hold absent and A's role-2 hold present, as the story requires.

## Design Notes

- Event before stream: the record and counts are read and the event written in one transaction; bytes stream after commit (a transaction never stays open on a slow download). A store failure mid-stream errors the stream (an incomplete ZIP is never silently "complete"); a missing object is flagged.
- `record.json` comes last so it can flag missing files. Rows are serialized whole (all columns), dates to ISO, minus `search`, `tokenHash`; each user-FK column `xBy`/`xUserId` gains `xName`.
- File name: `<id>-` + name with `/ \ : * ? " < > |` and control characters replaced by `_`, capped at 120 characters keeping the extension; ASCII fallback not needed (fflate sets the UTF-8 flag).
- 6.9 reuses `candidateRecordTx` and `candidateZipEntries(prefix = "candidates/<id>/")`.

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_68 npx vitest run` -- all pass
- `npx tsc --noEmit && npm run lint` -- clean
- `E2E_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_e2e_68 PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/500960537558/scratchpad/pw66 flock /tmp/claude-0/s/500960537558/scratchpad/e2e.lock npx playwright test tests/e2e/export.spec.ts --trace off` -- passes

## Auto Run Result

Status: built

- Summary: `GET /records/export/candidates/<personId>` streams `candidate-<last8>-<date>.zip` (README.txt, documents/<id>-<safe name>, record.json) for `record.manage`; one `record.exported` event `{scope, personId, applicationCount, documentCount}`; refusals recorded; 404 with no event for unknown people. Buttons on the profile's Records card; explanation on /records.
- Files: see Implementation Notes.
- Review: Quick lens run inline (no subagent tool): 4 findings — 1 low patched (no `download` attribute), 2 low rejected, 1 false.
- Follow-up review recommended: false (no high or medium patched).
- Verification: `npx tsc --noEmit` clean; `npm run lint` clean; `npx vitest run` 55 files / 800 tests passed; e2e `export.spec.ts` and `records.spec.ts` passed.
- Residual risks: the event is written when the export starts; a stream that fails afterwards (file store error) leaves the event and a broken download. fflate writes no ZIP64, so one ZIP stays under 4 GB (fine for one candidate; matters for 6.9).

### Independent full review (orchestrator, 2026-12-15)

Access (session first, assertAccess refuses link/applicant actors, re-check in withAccess), other-candidate isolation, secrets (no token hashes, auth rows, audit log), zip paths, streaming memory and audit details: all clean.

- [important] [patched] A role-wide legal hold's free-text reason went into every candidate's record.json and could name other people (e.g. on a subject-access request). The candidate export now keeps only that a role hold exists and when; the reason stays in the admin's whole-system roles.json. Test added.
- [nit] [patched] A failure after the download started was never logged: `zip_stream.failed` (kind and code only) is now logged before the stream errors.
- [nit] [deferred] An R2 body opened just before a cancelled download is not cancelled; [nit] [deferred] permission checked twice (harmless); [nit] [deferred] no test proving lazy reads.
- After fixes: `npx vitest run` 55 files, 800 tests pass; tsc and lint clean.
