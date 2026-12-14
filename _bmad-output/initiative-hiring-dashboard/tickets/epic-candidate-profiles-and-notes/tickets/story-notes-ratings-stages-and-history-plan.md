---
title: 'Notes, ratings, stages and history'
type: feature
ticket: 3
created: '2026-12-14'
status: done
baseline_revision: 'd433b28356db1eed00726ac32a6a7a0d364ceda9'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes/arch-epic-candidate-profiles-and-notes.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/mockups/epic-2-screens.html
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes/prd-epic-candidate-profiles-and-notes.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E02-REQ-21, E02-REQ-22, E02-REQ-23, E02-REQ-24, E02-REQ-25, E02-REQ-26, E02-REQ-27, E02-REQ-28, E02-REQ-29, E02-REQ-30, E02-REQ-31, E02-REQ-32, E02-REQ-48, E02-REQ-49, E02-REQ-54, E02-REQ-55, E02-REQ-56, E02-REQ-42, E02-REQ-43, E02-REQ-50; INV-1, INV-9

**Problem:** The profile has no notes, rating, moves, outcomes or history, and closing a role leaves its open applications open with no who/when.

**Approach:** Add a `note` table (migration 0005) and close-out columns on `role`; hiring operations for notes, rating, stage moves, outcomes, reopen and close-out declines, each writing `application_history` in the same transaction; gated access functions with id-only audit details; AD-20 domain refusals in `withAccess`; profile Notes, History, rating control and Move menu as their own components; the close-out dialog gains the decline reason and the summary gains who and when.

## Boundaries & Constraints

**Always:** INV-1 (Shared by choice), INV-9 (Every access recorded). Every read and change goes through `src/access` and `withAccess`; module direction UI → `src/access` → `src/hiring` → `src/core`. Audit details hold only ids, enum values and counts (never note text, reasons or names). Permissions: `application.move` (stages and outcomes) and `rating.set` for hiring manager and admin; `note.write_own` for all three app roles. Audit names: `note.created`, `note.updated`, `application.rated`, `application.stage_changed`, `application.declined`, `application.withdrew`, `application.hired`, `application.reopened`. Setting an outcome sets `decided_at` to now; reopening clears it. Every move, outcome and reopen needs a non-blank reason. History is read from `application_history`, never from audit events.

**Never:** no note deletion; no works-with-minors hire gate (E06); no scoring or scorecards; no change to S1's role statuses or attachment count rule; no document upload or document history text beyond a generic line (story 2.2); no import (2.4) or search (2.5, but the note `search` column is created here per the arch table); no migration number other than 0005.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E02-REQ-21, 22 | Interviewer writes a note | Chad, body "Warm, clear" | Note saved; hiring manager's profile lists it with Chad as author; history "wrote a note" | Blank body: field error, nothing saved |
| E02-REQ-23 | Author edits own note | Chad edits his note | Text replaced, "edited <date>", history "edited a note" | Same text: no change, no event |
| E02-REQ-24, AD-20 | Edit another's note | Chad edits HM's note | `forbidden`; `refused` event `note.updated` with rule `not_author`; note unchanged | Message "You can only edit your own notes." |
| E02-REQ-25, 26 | Rate | HM sets Top candidate | Rating on profile and list; list sorted by rating puts Sam first; history "rated Top candidate" | Interviewer: refused and recorded |
| Clear rating | Clear | Maybe → none | No rating; history "cleared rating (was Maybe)" | — |
| E02-REQ-27, 28 | Move stage | Reason blank, then "Strong interview" | Blank refused; then new stage on profile and list; history quote | Stage not in own version or same stage: refused |
| E02-REQ-29, 30, 54 | Decline then move | Reason blank, then given; then move | Blank refused; outcome Declined, `decided_at` set; move refused | — |
| E02-REQ-31, 56 | Withdrawal | Reason blank, then candidate's reason | Outcome Withdrew, reason kept | — |
| E02-REQ-48 | Hire | Reason given | Outcome Hired; move and reopen refused | — |
| E02-REQ-55, Reopen clears date | Reopen | Declined and Withdrew, with reason | Outcome, reason and `decided_at` cleared; can move again | Hired: refused |
| Reopen in a live role | Reopen on Filled role, then Open role | — | First refused, second allowed | Message names the role status |
| E02-REQ-49 | Mark Filled with 3 open + 1 hired | Reason "Position filled.", count 2 | 3 Declined with that reason, hired untouched; summary "Filled Dec 14 by <name> · Emailed attachments…: 2 · 3 open applications declined: "Position filled."" | Reason blank with open applications: field error, nothing changed |
| E02-REQ-43 | Interviewer rates, moves, declines, reopens | — | Each refused and recorded | — |
| E02-REQ-50, 42 | Admin does each action | — | Allowed; matching audit events | — |
| Audit details | All of the above | — | No note text, reason or name in any audit detail | — |

</frozen-after-approval>

## Code Map

- `src/access/index.ts` -- `withAccess`: catch `NotPermittedError` (from `src/core/errors.ts`), record `refused` with `{permission, rule}` after rollback, throw `AccessRefusedError` carrying the domain message.
- `src/access/roles.ts` -- `hiringResult` (use the refusal's own message when set), `permissionFirst`, `changeRoleStatus` (add `declineReason`, audit `declinedCount` + `declinedApplicationIds`).
- `src/access/candidates.ts` -- `getApplication`: also load notes and history in the same `withAccess` run (one `application.viewed` event).
- `src/identity/permissions.ts` -- add `application.move`, `rating.set` to the list and `HIRING_MANAGER`.
- `src/hiring/schema.ts` -- add `note` (with generated `search` tsvector) and role columns `closed_at`, `closed_by`, `close_out_reason`, `close_out_declined_count`.
- `src/hiring/candidates.ts` -- `appendHistoryTx` (reuse), `getApplicationTx` (add `outcomeReason`, `decidedAt`, `ownStages`, `currentSetupVersion`), `listApplicationsTx` (unchanged; already returns rating/stage).
- `src/hiring/roles.ts` -- `changeRoleStatusTx` (close-out declines + who/when; clear on reopen), `summaryColumns`/`getRoleTx` (`openCount`, closed-by name).
- `src/hiring/setup-definition.ts` -- `stageLabel`/`stageLabelText` for history stage names.
- `app/(staff)/roles/actions.ts` -- `guarded`, `bare`, `revalidateHiring`; add note/rating/move actions.
- `app/(staff)/roles/ui.tsx`, `badges.tsx` -- `Dialog`, `ErrorBox`, button classes, `RatingBadge`, `OutcomeBadge`.
- `app/(staff)/roles/[roleId]/status-menu.tsx`, `role-header.tsx` -- close-out dialog and summary.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` -- shared with story 2.2: only add the header controls and the right column.
- `tests/integration/helpers.ts` -- `resetDatabase` truncates `note`; `nonIdDetails` for the audit check.
- `tests/integration/roles.test.ts` -- close-out tests that fill a role with open applications now pass a reason.

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/schema.ts`, `db/migrations/0005_*` + journal/snapshot -- note table, role close-out columns; generate, then rename to 0005.
- [x] `src/core/errors.ts`, `src/access/index.ts` -- `NotPermittedError` and its recording in `withAccess` (AD-20).
- [x] `src/identity/permissions.ts` -- two new permissions.
- [x] `src/hiring/notes.ts` -- `writeNoteTx`, `editNoteTx`, `listNotesTx`.
- [x] `src/hiring/moves.ts` -- `setRatingTx`, `moveStageTx`, `setOutcomeTx`, `reopenTx`, `listHistoryTx`, reason schema.
- [x] `src/hiring/roles.ts`, `src/hiring/candidates.ts` -- close-out declines and who/when; profile fields.
- [x] `src/access/notes.ts`, `src/access/moves.ts`, `src/access/roles.ts`, `src/access/candidates.ts` -- gated functions.
- [x] `app/(staff)/roles/actions.ts` -- server actions.
- [x] `app/(staff)/roles/[roleId]/applications/[applicationId]/{notes-card,history-card,rating-control,move-menu}.tsx`, `page.tsx` -- profile UI.
- [x] `app/(staff)/roles/[roleId]/status-menu.tsx`, `role-header.tsx`, `page.tsx` -- close-out reason and summary.
- [x] `tests/integration/notes.test.ts`, `tests/integration/moves.test.ts`, `helpers.ts`, `roles.test.ts`, `permissions.test.ts` -- every matrix row.
- [x] `tests/e2e/profile.spec.ts` -- interviewer note, HM rate/sort/move/decline/reopen/hire, history with who and when.
- [x] `README.md` -- notes, ratings, moves section; migration 0005.

**Acceptance Criteria:**
- WHERE an interviewer views a profile, the hiring dashboard shall show the note composer and Edit only on their own notes, a read-only rating, and no Move or Reopen.
- WHEN the server accepts a note, rating or move, the profile shall show it and a 4-second saved message, and the history shall show it at the top with actor and time.
- WHILE an application is Declined or Withdrew in an Open or On Hold role, the header shall show Reopen… instead of Move; a Hired application shall show neither.

## Implementation Notes

- 2026-12-14: Checkpoint 1 approved by the hiring manager (relayed by BMad HQ), plan as written including the defaults: reasons 1–1,000 characters and notes up to 10,000; re-saving the same rating or note text records nothing; document history entries show generic text until story 2.2 enriches them.
- Environment: `npm ci` done; local Postgres 16 running with role `hd` and databases `hiring_dashboard_dev`, `_test`, `_e2e`. Playwright Chromium is pre-installed; do not run `playwright install` (see story 2.1's plan for the browser-revision symlink workaround if e2e cannot find the browser).
- 2026-12-14 build: `appendHistoryTx` moved to `src/hiring/history.ts` (re-exported from `candidates.ts`) so `roles.ts` can write close-out history without a roles ↔ candidates import cycle. `RoleSummary` gains `closedAt`, `closedByName`, `closeOutReason`, `closeOutDeclinedCount`; `RoleDetail` gains `openCount`. `role.status_changed` carries `declinedCount` and `declinedApplicationIds` only at Filled/Closed. The saved message is one page-level `SavedMessage` fed by `announceSaved()` (a window event), so it survives Move ▾ unmounting when the header switches to Reopen…. Migration generated as 0004 and renamed to `0005_notes_and_close_out` (journal tag and snapshot renamed to match).
- 2026-12-14 tests: `tests/e2e/profile.spec.ts` uses its own hiring manager (Paula Manager) so `roles.spec.ts` can still count its hiring manager's `application.created` events. `roles.spec.ts` now enters the decline reason at Mark filled, checks the who/when summary, and reads the two declined applications under the All chip (Active hides them after close-out). E2E ran with `PLAYWRIGHT_BROWSERS_PATH` pointing at a scratch folder of 1259 → 1243 symlinks.
- **2026-12-14, Neon migrated (after merge, ec14df9).** Applied `0005_notes_and_close_out` (sha256 718140a2…, journal `when` 1797267552091) to the Neon `production` branch (`neondb` on `ep-summer-morning`, the origin of the preview's Hyperdrive `hiring-dashboard-preview`, re-checked through the Cloudflare API) over Neon's HTTPS SQL endpoint, in one transaction: its 10 statements plus the `drizzle.__drizzle_migrations` row `drizzle-kit migrate` writes. Before: ids 1-4 matching the hashes of 0000-0003, only 0005 pending. After: ids 1-5; `note` present and empty with the generated `search` column and the GIN index `note_search_idx`; `role` has `closed_at`, `closed_by`, `close_out_reason`, `close_out_declined_count`; `audit_event_append_only` trigger still present. No seeding or other writes. Applied by the story 2.1 session with the hiring manager's approval; connection details came from the Neon API and were never printed or stored.
- **2026-12-14, preview check (hiring manager).** On the deployed preview, after migration 0005, the hiring manager ran all of the plan's preview checks and all passed. Story accepted.

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens), 2026-12-14** -- 1 finding: high 0, medium 1, low 0, false 0, maybe-false 0. Routes: 1 patch, 0 rejected, 0 defer.

| # | Finding | Verdict | Route | Evidence / action |
|---|---------|---------|-------|-------------------|
| 1 | Reopen can race a close-out and leave an open application in a Filled or Closed role | medium | patch | Confirmed: `lockApplication` read the role status unlocked, and close-out's `outcome is null ... for update` skips a still-Declined row under READ COMMITTED, so neither waited for the other. Fixed: `lockApplication` locks the role `FOR SHARE` before the application `FOR UPDATE` (the same role-then-application order as `changeRoleStatusTx` and `addCandidateTx`, so no deadlock) and re-checks the role id. |

After the patch: `npm run typecheck`, `npm run lint`, `npm test` (214 passed), `npm run e2e` (10 passed) all green.

## Design Notes

- **AD-20:** `class NotPermittedError extends Error { rule: string }` in `src/core/errors.ts`; `editNoteTx` throws `new NotPermittedError("not_author", "You can only edit your own notes.")`. `withAccess` catches it like `STALE_ACTOR`: refusal event `{permission, rule}` written after the rollback; `AccessRefusedError` gains an optional message used by `hiringResult`.
- **Close-out storage:** role gets `closed_at`, `closed_by`, `close_out_reason`, `close_out_declined_count`, set at Filled/Closed in the same transaction that declines every open application (history `declined` per application with the reason; Hired untouched), cleared on reopen like `attachment_count`. Reason required only when open applications exist; trim, max 500. Close-out reason is role data, not applicant content.
- **History display:** `listHistoryTx` joins `user` for the actor name and resolves stage ids to labels (newest name, "vN" tag); ratings by label; notes "wrote a note"/"edited a note" with no text; document kinds as "uploaded a document"/"removed a document" (story 2.2 may enrich). Newest first; first 20 then **Show all**.
- **Ended header actor/date:** `decided_at` and `outcome_reason` from the application; the actor from the newest history entry of that outcome kind.
- **No-op saves:** same rating or same note text returns ok with no event and no history.
- **Unsaved note:** `beforeunload` plus a capture-phase click guard on in-page links asks "Discard your unsaved note?" (the stage editor's pattern).
- **Profile layout:** right column wraps Notes then History; below 760px it uses `display: contents` with `order` so Notes comes first and History last (E02-UX-31), leaving the left column for story 2.2.
- **Reasons:** trimmed, 1–1000 characters; note bodies 1–10,000, line breaks kept.

## Verification

**Commands:**
- `npm run typecheck` -- expected: no errors.
- `npm run lint` -- expected: no errors.
- `npm test` -- expected: all integration tests pass.
- `npm run e2e -- --trace off` -- expected: all Playwright specs pass (with the browser-revision symlink from story 2.1's notes if needed).

**Manual checks (if no CLI):**
- Profile at 1280px and 390px matches the mockup's Candidate profile layout and DESIGN.md tokens (screenshots).
