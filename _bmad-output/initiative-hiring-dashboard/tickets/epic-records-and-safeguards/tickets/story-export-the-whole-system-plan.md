---
title: "Export the whole system"
type: feature
ticket: 9
created: '2026-12-15'
status: done
baseline_revision: 'c67866081904ed0975240c5031a6c9ef4ce3cfde'
route: full
route_source: pinned
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
warnings: []
deferred:
  - summary: >-
      fflate writes no ZIP64, so a whole-system export over 4 GB (or 65,535 entries) would be unreadable.
    evidence: |-
      fflate's Zip has no ZIP64 support. The church's scale (tens of roles, hundreds of candidates, documents up to 25 MB) keeps the export far below this; revisit if the export grows past about 1 GB.
    location: >-
      src/core/zip-stream.ts
    severity: low
  - summary: >-
      A whole-system export runs as one Worker request; a very large export could meet the platform's request limits.
    evidence: |-
      Documents are stored, not deflated (little CPU), and the response streams; not measured on the preview. Settle by timing an export on the preview with realistic test data.
    location: >-
      app/(staff)/records/export/system/route.ts
    severity: medium (unverified)
---

<intent-contract>

## Intent

**Traces:** E06-REQ-18, E06-REQ-19, E06-REQ-20, E06-REQ-21; INV-1, INV-7, INV-9

**Problem:** The church can export one candidate (6.8) but has no full copy of its hiring data: roles, templates, staff and every candidate.

**Approach:** An admin-only permission `record.export_all` gates `GET /records/export/system`. One `withAccess` transaction reads the church-level data (roles with versions, share links and viewers, role holds; templates; users) and the person ids, and writes one `record.exported` event with counts; the ZIP then streams each candidate through 6.8's `candidateRecordTx` + `candidateZipEntries` under `candidates/<id>/`, each in its own short transaction that re-checks the admin still holds the permission.

## Boundaries & Constraints

**Always:** INV-1 (all reads in `src/access/exports.ts`, gate first, refusals recorded). INV-7 (every role and every person). INV-9 (one event, ids/enums/counts only). No token hashes, sessions, accounts or verifications in the ZIP. No audit log in the ZIP.

**Never:** No migration. No change to the 6.8 layout. No per-candidate audit events. No purge (6.7).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E06-REQ-18 | admin exports | 2 roles, 3 people, templates | 200 ZIP: README, roles.json, templates.json, users.json, candidates/<id>/… ×3 | — |
| E06-REQ-18 | candidate folder | person A | equal to A's single export (same record.json data, files) | — |
| E06-REQ-21 | hiring manager / interviewer | — | 403, one refused event | nothing read |
| E06-REQ-18 | no session / cross-site | — | 401 / 403 | — |
| E06-REQ-18 | admin demoted mid-stream | — | stream errors | — |
| E06-REQ-20 | export | — | one allowed system event with counts | — |

</intent-contract>

## Code Map

- `src/identity/permissions.ts`, `tests/integration/permissions.test.ts` -- add `record.export_all` (admin only).
- `src/records/candidate-export.ts` -- reuse `candidateRecordTx`, `candidateZipEntries`, the row `serialize` (export it) for roles/templates/users.
- `src/access/exports.ts` -- add `exportSystem`; `src/identity/users.ts` (`getActorStateTx`) + `can` for the per-candidate re-check.
- `src/core/schema.ts` (`user`), `src/hiring/schema.ts` (`role`, `roleSetupVersion`, `shareLink`, `shareLinkViewer`, `legalHold`), `src/comms/schema.ts` (`messageTemplate`).
- `app/(staff)/records/export/candidates/[personId]/route.ts` -- move its headers/text helpers to `src/http/export-response.ts` and share.
- `app/(staff)/records/page.tsx` -- admin-only button.

## Tasks & Acceptance

**Execution:**
- [x] `src/identity/permissions.ts` + test -- `record.export_all`, admin only.
- [x] `src/records/system-export.ts` -- `systemSnapshotTx(tx)` (roles.json, templates.json, users.json data, person ids, counts), `systemReadme`, `systemZipEntries(snapshot, meta, readCandidate, open)`, `systemZipName`.
- [x] `src/access/exports.ts` -- `exportSystem(actor, now)`.
- [x] `src/http/export-response.ts`; both routes use it; `app/(staff)/records/export/system/route.ts`.
- [x] `app/(staff)/records/page.tsx`, `app/(staff)/records/export-link.tsx` -- "Download everything (ZIP)" for `record.export_all`.
- [x] `README.md` -- Export section.
- [x] `tests/integration/system-export.test.ts` -- matrix rows.

**Acceptance Criteria:**
- E06-REQ-18: WHEN an admin opens /records, the page shall show "Download everything (ZIP)"; WHEN a hiring manager does, it shall not.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all export checks passed (admin whole-system ZIP completed; hiring manager sees no button); merged as #72 (1b2ed86).

- No subagent tool in this session: implemented and reviewed inline (as in 6.8).
- Files: `src/identity/permissions.ts` (+ test: `record.export_all`, admin only), `src/records/system-export.ts` (snapshot, README, entries, name), `src/records/candidate-export.ts` (exports `serialize`, `collectStaff`, `Row`, `Json`), `src/access/exports.ts` (`exportSystem`, `ExportPermissionLostError`), `src/http/export-response.ts` (shared headers; 6.8 route now uses it), `app/(staff)/records/export/system/route.ts`, `app/(staff)/records/export-link.tsx` and `page.tsx` (admin-only button), `README.md` (Export section), `tests/integration/system-export.test.ts`, `tests/e2e/export.spec.ts` (admin download, HM sees no button).
- users.json is built from an explicit column list (id, name, email, appRole, active, dates), so a new user column never leaks by default.

## Plan Change Log

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 5 findings — high 0, medium 1, low 3, false 1, maybe-false 0
- findings:
  - `[medium]` `[defer]` Very large exports may meet Worker request limits — unmeasured; deferred with what would settle it (timed preview export).
  - `[low]` `[defer]` No ZIP64 in fflate: over 4 GB the ZIP breaks — far above the church's scale; deferred.
  - `[low]` `[reject]` A stream error after the 200 (demotion, store failure) is not logged by the export code — the download visibly fails and the runtime's error log is sanitized by the log guard; adding logging inside the pure zip module is extra surface for a rare case.
  - `[low]` `[reject]` `exportSystem` checks the permission twice (`assertAccess`, then `withAccess`) — harmless, same pattern as 6.8, and keeps the snapshot from running for a refused actor.
  - `[false]` `[reject]` Candidates added after the gate are missing from the ZIP — by design: the list is fixed in the gated transaction and the event counts match it.

## Design Notes

- The candidate list is fixed in the gated transaction; each candidate is read afresh when the stream reaches it (consistent per candidate, not across the whole ZIP). The event counts what the gate saw.
- Per-candidate re-check: `getActorStateTx` + `can(appRole, "record.export_all")`; failing throws, erroring the stream.

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_68 npx vitest run` -- all pass
- `npx tsc --noEmit && npm run lint` -- clean

## Auto Run Result

Status: built

- Summary: admin-only `record.export_all`; `GET /records/export/system` streams `hiring-dashboard-export-<date>.zip` (README.txt, roles.json, templates.json, users.json, candidates/<person id>/ = the 6.8 layout) candidate by candidate, re-checking the admin per candidate; one `record.exported` system event with counts; refusals recorded. "Download everything (ZIP)" on /records for admins; README Export section.
- Review: Quick lens inline — 0 patched, 2 deferred, 3 rejected (see triage log).
- Follow-up review recommended: false.
- Verification: tsc and lint clean; `npx vitest run` 56 files / 807 tests passed; e2e `export.spec.ts`, `records.spec.ts` passed.
- Residual risks: see deferred (size limits).
