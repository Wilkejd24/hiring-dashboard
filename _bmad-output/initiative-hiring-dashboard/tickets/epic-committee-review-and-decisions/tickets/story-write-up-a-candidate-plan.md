---
title: 'Write up a candidate'
type: feature
ticket: 1
created: '2026-12-15'
status: done
baseline_revision: '0fe60500e562bda3eb652347e671bf0c5de5b8f7'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-04, E03-REQ-05, E03-REQ-06, E03-REQ-07, E03-REQ-51, E03-REQ-52, E03-REQ-53; INV-1, INV-9

**Problem:** The hiring manager and Chad write the candidate writeup outside the app (a document emailed to the committee); the profile has nowhere to keep it.

**Approach:** A `candidate_writeup` row per application (four texts — summary, strengths, concerns, questions — and a version) in migration `0011`, which also adds all seven Epic 3 history kinds (AD-30); hiring operations to read and save with an optimistic version check (AD-29); a gated access function with the existing permission `writeup.manage` (hiring manager, admin; interviewers read only) and event `writeup.updated`; a Writeup card at the top of the profile's right column.

**Decisions (hiring manager, 2026-12-15, through BMad HQ):** Q1 — only hiring manager and admin write the writeup; interviewers read it. Q2 — four sections: "Summary of the candidate", "What we like about them", "Concerns we still have", "Specific questions we still need answered". AI drafting is a separate later story.

## Boundaries & Constraints

**Always:** INV-1 (Shared by choice), INV-9 (Every access recorded). Reads come with `getApplication` (one `application.viewed` event); saves through `withAccess` with id-only audit details (`applicationId`, `roleId`, `version`). History entry `writeup_updated` holds no text. Unchanged save writes nothing. A stale base version is refused with code `conflict` and the stored texts; nothing written, no audit event. Each text trimmed at the ends, ≤ 10,000 characters; all four empty on first save refused. Migration only adds (README "Expand first"); `ADD VALUE IF NOT EXISTS`; no use of the new enum values inside the migration. Queries run as `hiring_app` (grants from 0009 default privileges).

**Never:** no share link, feedback or votes (stories 3.2–3.4); writeup text never in audit details, history or logs; no change to notes, rating, move or document behaviour; no migration number other than `0011`.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E03-REQ-01, E03-REQ-02 | First save | HM saves four texts, base version 0 | Row version 1; profile shows all four | — |
| E03-REQ-03 | Interviewer reads only | Chad opens the profile; Chad saves | Sees the writeup, no Edit; save `forbidden` + `refused` event | — |
| E03-REQ-04 | History | two changed saves | two `writeup_updated` entries naming each user | — |
| Unchanged save | same texts | base = current | `{changed:false}`; no history, no event, version unchanged | — |
| E03-REQ-05 | Stale save | base 1, stored 2 | `conflict` with stored texts, version and editor | nothing written |
| E03-REQ-07 | Too long | 10,001 characters in either text | `invalid_input` with field message | nothing written |
| Empty | all four blank | first save | `invalid_input` "Write something first." | nothing written |
| E03-REQ-53 | No permission | interviewer, null actor or deactivated user | `forbidden`; `refused` event `writeup.updated` | — |
| E03-REQ-52 | Admin | admin saves | allowed | — |
| Unknown | bad or unknown application id | any | `not_found` | no allowed event |

</frozen-after-approval>

## Code Map

- `src/hiring/model.ts` -- `historyKinds`: append `writeup_updated`, `writeup_drafted_ai`, `shared`, `unshared`, `committee_feedback_added`, `vote_recorded`, `vote_corrected` (order kept)
- `src/hiring/schema.ts` -- add `candidateWriteup` table (PK `application_id` FK, `summary`, `strengths`, `concerns`, `questions`, `version`, `created_at`, `updated_at`, `updated_by` FK user; checks: version ≥ 1, lengths ≤ 10,000)
- `src/hiring/writeups.ts` (new) -- `writeupSchema`, `getWriteupTx`, `saveWriteupTx`; throws `HiringInputError("conflict", …, undefined, details)` with current texts on version mismatch; appends history via `appendHistoryTx`
- `src/access/writeups.ts` (new) -- `saveWriteup(actor, applicationId, input)` on the `notes.ts` pattern: `permissionFirst` → validate → `withAccess`; returns `ActionResult<{version, changed}>`; conflict returned via `hiringResult`
- `src/access/candidates.ts` -- `ApplicationProfile` gains `writeup`; `getApplication` loads it in the same transaction; details add `hasWriteup`
- `src/identity/permissions.ts` -- no change: `writeup.manage` already held by hiring manager and admin
- `app/(staff)/roles/actions.ts` -- `saveWriteupAction(applicationId, input)` mirroring `writeNoteAction`, but returns the conflict payload
- `app/(staff)/roles/[roleId]/applications/[applicationId]/writeup-card.tsx` (new) -- view mode (two headed texts, "Last changed by … · time", Edit) and edit mode (two textareas, Save/Cancel, unsaved guard, conflict box showing the newer text and "Use the newer text")
- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` -- render WriteupCard first in the right column
- `app/(staff)/roles/[roleId]/applications/[applicationId]/history-card.tsx` -- describe the seven new kinds
- `app/(staff)/roles/[roleId]/setup/stage-editor.tsx:288` -- stage numbers `#6d6a66` (Epic 2 A4)
- `db/migrations/0011_candidate_writeup.sql` + snapshot + journal -- via `npm run db:generate`, then hand-check (`IF NOT EXISTS` on ADD VALUE)
- `tests/integration/helpers.ts` -- add `candidate_writeup` to `resetDatabase`'s TRUNCATE
- Reuse: `ui.tsx` (`inputClass`, `primaryButton`, `textButton`, `ErrorBox`, `FieldError`, `announceSaved`, `useUnsavedGuard`), `format.ts` (`formatDayTime`)

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/model.ts`, `src/hiring/schema.ts`, migration `0011` -- schema and kinds -- AD-29, AD-30
- [x] `src/hiring/writeups.ts`, `src/access/writeups.ts`, `src/identity/permissions.ts`, `src/access/candidates.ts` -- domain and gate -- E03-REQ-01..07, 51, 52, 53
- [x] `app/(staff)/roles/actions.ts`, `writeup-card.tsx`, `page.tsx`, `history-card.tsx`, `stage-editor.tsx` -- UI -- E03-REQ-02, 05, 06
- [x] `tests/integration/writeups.test.ts` (new), `helpers.ts`, `permissions.test.ts` if it enumerates the table -- every matrix row, audit details id-only
- [x] `tests/e2e/writeup.spec.ts` (new) -- HM writes, interviewer edits, stale tab refused with newer text, history lists both
- [x] `README.md` -- "Roles and candidates" gains one paragraph on the writeup and migration 0011

**Acceptance Criteria:**
- E03-REQ-06: WHEN a user opens a profile with a writeup, the hiring dashboard shall show the four texts with "Last changed by <name>" and the time.
- WHEN a profile has no writeup and the user may write one, the hiring dashboard shall show "No writeup yet" and a Write button.

## Implementation Notes

- Built by a coding subagent from this plan, then merged with origin/main twice (main added 0011_wipe_applicant_data and 0012_messages): the migration is `db/migrations/0013_candidate_writeup.sql` (sha256 36036beaa85c4a9d3adde4ea71e881cd55129fee55bcef69e5487c44968bf725); `drizzle-kit generate` shows no drift; enum values follow Epic 5's.
- Permission is the existing `writeup.manage` (hiring manager decision Q1); no permission table change.
- A first save with all four texts empty is refused; later saves may clear texts.
- A retried save whose texts equal the stored ones returns the stored version unchanged instead of a conflict (review #2).
- Checks: typecheck, lint clean; `npm test` 37 files, 488 tests; Playwright 17/17 including `writeup.spec.ts`.

- **Preview check, 2026-12-15 (hiring manager, Safari):** all four writeup checks passed on the live app after #40 (`9ccbc53`; migration 0014_candidate_writeup applied by CI run 49452754285, whose test job passed on re-run after a teardown error in messages.test.ts): writing and saving the four sections showed "Last changed by you"; a save from a second, out-of-date tab was refused and showed the newer text; an interviewer saw the writeup with no Write or Edit button; History showed "updated the writeup".

## Plan Change Log

## Review Triage Log

**Pass 1 (quick lens, 2026-12-15).** Verdicts: high 0, medium 2, low 4, false 0, maybe-false 0. Patched 5, rejected 1.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | "Use the newer text" discards typed edits without the discard prompt | medium | patch | `takeNewer` sets draft and start together, so the unsaved guard turns off; now asks "Discard your unsaved writeup?" first |
| 2 | A retried save that already committed is reported as a conflict with the user's own text | medium | patch | Base version unchanged after a client-side network error; conflict path now returns the unchanged result when stored texts equal the submitted ones |
| 3 | Whole stored writeup inside `ErrorBox` (`role="alert"`) | low | patch | `ui.tsx:41`; only the refusal message stays in the alert |
| 4 | Zod counts UTF-16 units, Postgres `char_length` code points; "under 10,000" wording | low | reject | Only text near 10,000 characters with emoji is affected; same check and wording as the notes card (E02) |
| 5 | README audit bullet omits writeup text from the never-logged list | low | patch | Direct correction |
| 6 | e2e time regex uses a literal space before AM/PM | low | patch | Newer ICU emits U+202F; now `\s` |

## Design Notes

- Version check in SQL, not just in code: `UPDATE … SET …, version = version + 1 WHERE application_id = $1 AND version = $base RETURNING`; zero rows → re-read and throw conflict. First save: `INSERT … ON CONFLICT DO NOTHING RETURNING`; no row → conflict. This holds under concurrent saves without a lock.
- The conflict result is a normal `ActionResult` failure: `fail("conflict", message, undefined, { version, summary, strengths, concerns, questions, updatedBy, updatedAt })` (all strings). `details` is never written to audit (HiringInputError contract), so text there is safe.
- Permission is the existing `writeup.manage` (hiring manager decision Q1); no new permission.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/writeups.test.ts tests/integration/permissions.test.ts tests/integration/migrations.test.ts tests/integration/lint-direction.test.ts` -- expected: pass
- `npm test` -- expected: full suite passes
- `npx playwright test tests/e2e/writeup.spec.ts tests/e2e/profile.spec.ts --trace off` -- expected: pass
