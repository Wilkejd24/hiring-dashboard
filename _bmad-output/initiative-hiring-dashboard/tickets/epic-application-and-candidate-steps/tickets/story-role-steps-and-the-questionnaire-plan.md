---
title: 'Role steps and the questionnaire'
type: feature
ticket: '3'
created: '2026-12-15'
status: done
baseline_revision: '0751661a94d3c6eea4beeb5fcd0f6edd31e7bb23'
route: full
route_source: pinned
risk: medium
review: thorough
review_source: pinned
lenses_ran: [blind-hunter, edge-case-hunter, verification-gap, intent-alignment]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-the-applicants-own-page-plan.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-04, E04-REQ-22, E04-REQ-23, E04-REQ-24, E04-REQ-26, E04-REQ-27, E04-REQ-28, E04-REQ-29, E04-REQ-30, E04-REQ-31, E04-REQ-32, E04-REQ-36, E04-REQ-37, E04-REQ-38, E04-REQ-39, E04-REQ-40; OKR-3; INV-4, INV-8, INV-9

**Problem:** Roles can't define their candidate steps or form questions, so questionnaires still go out by email and come back as attachments.

**Approach:** Extend the versioned setup definition (AD-13, AD-E4-6) with `formQuestions` and `candidateSteps`; a Steps editor on the Setup tab; the apply page lists the role's steps (INV-4) and asks the form questions; from the profile the hiring manager sends a step (or asks again), which emails the applicant through Epic 5's comms; the applicant answers a questionnaire on `/my`; the profile and candidate list show step states and answers (AD-E4-7).

## Boundaries & Constraints

**Always:** INV-4 (the role's steps listed on the apply page before Submit); INV-8 (applicant step reads and writes go through 4.2's applicant gate, scoped to the link's application); INV-9 (every step send, reopen and submission recorded; details ids, enums, counts only — never question text or answers). Answers are rendered as plain text only. A submitted step is final for the applicant (PRD D9). Setup changes past Draft make a new version; applications keep theirs (AD-5).

**Never:** answering intro video or assessment steps, or assessments on the form (4.4; those step kinds are configurable here and show as "Waiting for the church" on `/my` until 4.4); the acknowledgment (4.5); a message table or send code of Epic 4's own; per-role assessment choice (hiring manager 2026-12-15: the assessment set is fixed).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-22/23 | Steps editor | add questionnaire (3 questions: short required, long optional, long required), intro video, assessments; reorder; rename; describe; save | saved in the definition; the stage editor's next save keeps the steps | field messages for empty title/label, >10 steps, >40 questions |
| E04-REQ-24 | Form questions | 2 short questions (one required) | asked on the apply form; answers saved with the application; required one missing → 400 field message | — |
| E04-REQ-26 | Versioning | change steps on an Open role with one application | new version; the existing application keeps its version's steps | — |
| E04-REQ-04 | Process shown | apply page of a role with steps | steps listed in order before Submit | — |
| E04-REQ-27 | Open on apply | questionnaire marked open on apply | `candidate_step` status `sent` created in the intake transaction (no email — the acknowledgment carries the link in 4.5) | — |
| E04-REQ-28 | Send | hiring manager sends the questionnaire | status `sent`, history `step_sent`, `candidate_step.sent`, `step_sent` email with a fresh personal link (redacted in storage) | no email address → refused with a message; nothing changes |
| E04-REQ-29 | Answer | applicant submits with a required answer missing; then complete | 400 field message; then `completed`, submission stored, history `step_submitted`, `candidate_step.submitted` | — |
| E04-REQ-30 | Draft kept | applicant types, reloads before submitting | answers restored from the device (localStorage keyed by step id, cleared on submit) | storage unavailable → form still works |
| E04-REQ-31 | Final | resubmit a completed step | refused, `NotPermittedError` rule `step_completed` recorded | — |
| E04-REQ-32 | Ask again | hiring manager asks again | earlier submission kept (superseded) and still shown; status back to `sent`; history `step_reopened`; email sent | — |
| E04-REQ-36 | On the profile | profile and role list | each step: state, sent/completed dates, answers (with the question text copied at submission); list shows "2 of 3 steps" | — |
| E04-REQ-39 | Interviewer | sends a step, asks again, edits steps | refused and recorded; interviewer reads steps and answers | — |
| INV-8 | Other application | applicant submits with another application's step id | refused (`unknown_step`), nothing stored | — |
| E04-REQ-40 | Secrets | logs, audit rows | no answers, question text, token or email | — |

</frozen-after-approval>

## Code Map

- `src/hiring/setup-definition.ts` -- add optional `formQuestions`, `candidateSteps` (AD-E4-6 limits); missing keys read as empty; keep `formatVersion: 1`; unique ids across steps and questions.
- `src/hiring/roles.ts` `saveStagesTx` / `src/access/roles.ts` `saveStages` -- the stage editor posts `{...saved, stages}`; add `saveSteps` (steps + formQuestions) sharing the versioning (deep compare; past Draft → new version). Server merges each editor's keys onto the current definition so one editor never drops the other's.
- `app/(staff)/roles/[roleId]/setup/` -- add `steps-editor.tsx` beside `stage-editor.tsx` (reuse its ↑/↓, drag, `moveStage`).
- `src/access/public.ts`, `src/hiring/intake.ts`, `src/hiring/intake-form.ts` -- form answers (field names `q_<id>`), validated against the current version and stored in `application_form_answer` (see Tasks); open-on-apply rows created in the intake transaction.
- `app/(apply)/jobs/[roleId]/page.tsx`, `apply-form.tsx` -- steps list before Submit, form questions.
- `src/access/applicant.ts` `withApplicantAccess`, `emailLinkTx` (4.2) -- reuse for the applicant page and the step email (`kind: "step_sent"`).
- `app/(apply)/my/page.tsx` -- steps list with states; questionnaire form.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` -- new `steps-card.tsx`; `history-card.tsx` already labels the step kinds; role list (`app/(staff)/roles/[roleId]/page.tsx`) gets a steps column.
- `src/identity/permissions.ts` -- `candidate_step.manage` (hiring manager, admin).

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/setup-definition.ts` -- schema keys and helpers (`stepsOf`, `formQuestionsOf`).
- [x] `src/hiring/schema.ts` -- tables `candidate_step` (`id`, `application_id`, `step_id`, `kind`, `status` sent|completed, `sent_at`, `sent_by` null, `completed_at` null; unique (application_id, step_id)), `step_submission` (`id`, `candidate_step_id`, `application_id`, `content` jsonb, `submitted_at`, `superseded_at` null), `application_form_answer` (`application_id` PK, `content` jsonb: `[{questionId, label, answer}]`, `created_at`).
- [x] `src/hiring/steps.ts` -- `saveStepsTx`, `sendStepTx`, `reopenStepTx`, `submitQuestionnaireTx`, `stepsOfApplicationTx`, `stepCountsTx`, content schema for questionnaire answers (≤ 10,000 chars long, ≤ 2,000 short).
- [x] `src/access/steps.ts` -- staff: `saveSteps` (`role.manage`), `sendStep`, `reopenStep` (`candidate_step.manage`, then `emailLinkTx` kind `step_sent` with redact, `send()` after commit); applicant: `getApplicantSteps`, `submitQuestionnaire` (through `withApplicantAccess`).
- [x] Intake: form answers and open-on-apply steps in `submitApplication`'s transaction.
- [x] Pages: steps editor; apply page steps list and form questions; `/my` steps and questionnaire (route handler `POST /my/steps/<stepId>` with same-origin and a size cap, or a server action); profile steps card with Send / Ask again; role list steps column.
- [x] Migration via `npm run db:generate`, renumbered at PR time.
- [x] Tests: `tests/integration/steps.test.ts` (every matrix row); grants in `audit-permanent`; reset in `helpers.ts`; `tests/e2e/steps.spec.ts` (setup → apply → send → answer on `/my` at 360 px → profile shows answers).
- [x] README: "Candidate steps" section; permission row.

**Acceptance Criteria:**
- E04-REQ-14 (carried): WHILE the viewport is 360 px wide, the apply page with form questions and the `/my` questionnaire shall show no horizontal scroll and controls at least 44 px tall.
- OKR-3: WHEN an applicant submits a questionnaire, the profile shall show the answers with no file or email involved.

## Implementation Notes

- Preview check (hiring manager, iPhone Safari, 2026-12-15): all role steps and questionnaire (setup + 9 steps) checks passed on main (after #75/#80).

- 2026-12-15: plan approved unattended. Based on story 4.2's branch (unmerged, PR #47). Intro video and assessment steps are configurable here; until 4.4 the applicant page lists them as "Waiting for the church" and they can't be sent (Send is offered only for questionnaire steps).

- Implementation (2026-12-15, subagent from this plan): migration `0016_candidate_steps.sql` (drizzle-kit named it 0015 and overwrote `meta/0015_snapshot.json`; renamed to 0016, snapshot moved to `meta/0016_snapshot.json`, 0015's restored from HEAD; `drizzle-kit generate` reports no changes). Expand only (three new tables).
- `saveStagesTx` now goes through `saveSetupTx(tx, roleId, userId, merge)`: each editor's keys are merged onto the current version; equality is a deep compare with empty optional keys normalised away. The stage editor still posts `{...saved, stages}`; the server takes only `stages`.
- The step email is queued in the same transaction as the staff change (so "no email address → nothing changes" is atomic); `send()` runs after commit. `applicant_link.issued` records `reason: "step_sent"`, `actor: "system"`.
- `getApplicantSteps` is folded into `getApplicantPage` (one gate call, one `applicant_page.viewed` with `stepCount`); `withApplicantAccess` now records a `NotPermittedError` from `run` as a refused event with its rule.
- "Open right after applying" creates rows only for kinds answerable now (`ANSWERABLE_STEP_KINDS = ["questionnaire"]`); 4.4 widens the list. A sent step can be sent again while To do (Send again); a completed one needs Ask again.
- Pure answer checks live in `src/hiring/answers.ts` (shared by the apply form, `/my` and the server).

## Plan Change Log

- 2026-12-15 (review patches): open-on-apply steps now email the personal link at apply time (`step_sent`, system actor) because 4.5's acknowledgment is not built yet; 4.5 replaces it. Drafts are keyed by application and step, expire after 7 days and are cleared on expired, closed, no-cookie and forget pages.

## Review Triage Log

### Pass 1 (2026-12-15) — thorough: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: medium 6, low 9 kept (all patch); rejected 5. Verbatim intent passed to lenses as a file path.

| # | Finding (lenses) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Unsent answers kept in localStorage forever, keyed by step only: a shared device shows one applicant's draft to the next (blind, edge) | medium | patch | `questionnaire-form.tsx` `writeDraft`. Key by application and step, 7-day expiry, cleared on expired/closed/no-cookie/forget and on 409. |
| 2 | Concurrent step edits silently overwrite each other (blind) | medium | patch | `saveStepsTx` merges onto the current version with no expected version. `stale_setup` refusal; editor resets to the saved definition. |
| 3 | Open-on-apply steps can't reach the applicant until 4.5 (blind) | medium | patch | No email at intake. Email the link (`step_sent`) when intake opens a step; 4.5's acknowledgment replaces it. |
| 4 | Form questions changed after page load → errors on fields the form doesn't show (blind, edge, verification-gap) | medium | patch | `public.ts` in-transaction `invalid_input`. 409 `form_changed`; test added. |
| 5 | Junk `q_` fields push out real answers (blind, edge) | medium | patch | Route keeps the first 20 `q_*`. Filter to the job's question ids. |
| 6 | Step total counts steps that can't be completed yet; sort ignores total (blind, edge) | low | patch | `stepCountsTx`. Answerable only; sort completed then total. |
| 7 | Closed application shows "To do" (blind, edge, agent note) | low | patch | Show waiting/closed. |
| 8 | Real step of another kind refused as "not part of your application" (blind, intent) | low | patch | `step_not_answerable`. |
| 9 | Editor default `long: true` vs schema `false` (blind) | low | patch | One default. |
| 10 | Editor keeps untrimmed text after save; index-keyed errors after reorder (blind, edge) | low | patch | Reset to saved; clear errors on change (with #2). |
| 11 | Ask-again "not completed" test hits the wrong branch (blind, intent) | medium | patch | Test fix. |
| 12 | `applicant_link.issued` details for step sends unchecked (verification-gap) | low | patch | Pre-verified. Assertion added. |
| 13 | History title for `step_reopened` unchecked (verification-gap) | low | patch | Pre-verified. Assertion added. |
| 14 | Storage-unavailable path untested (verification-gap) | low | patch | Pre-verified. e2e with throwing localStorage. |
| 15 | `stepCountsTx` loads each application's definition (blind) | low | reject | A few hundred applications a year; the read is one query. Not worth a SQL rewrite now. |
| 16 | Missing setup version at intake gives a TypeError (edge) | low | reject | The version is read in the same transaction that just used it; unreachable. |
| 17 | Plan names `getApplicantSteps`; it lives in `getApplicantPage` (edge, intent) | false | reject | Recorded deviation in Implementation Notes (one gate call per view). |
| 18 | No-email Send refusal and interviewer refusals reachable only by API (intent) | false | reject | The UI hides the actions; the server refusals are tested and recorded where they can happen. |
| 20 | After patch #2: `stale_setup` compares version numbers, and a Draft role edits version 1 in place, so two people editing steps on a Draft role can still overwrite each other (implementer) | low | reject | Draft roles are set up by one hiring manager before opening; each save merges only its own keys, so stages are never lost. |
| 19 | Open-on-apply writes no `candidate_step.sent` event (intent) | low | reject | Counted on `application.applied` (`openStepCount`); with #3 the email is also recorded by Comms. |

## Design Notes

- Form answers live in their own table, not in `step_submission`: they are part of applying, not a step.
- The step email reuses 4.2's `emailLinkTx` with kind `step_sent`: subject "A next step for your application", body names the role and the step title, with the personal link.
- A step with no `candidate_step` row is "Not sent". Steps come from the application's own setup version.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass (migrations.test.ts sandbox-only failure)
- `npx drizzle-kit generate` -- no changes
- `PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/165866473086/scratchpad/pw npm run e2e -- --trace off` -- all pass

### Completion notes
- Review patch run interrupted by a usage limit and a machine restart; redone from `a82c3b7`.
- Merged origin/main (Epic 5's 0016_logged_contact and its "Last contact" column). Conflicts in the role page, `src/access/roles.ts` and test helpers resolved keeping both the Steps and Last contact columns.
- Migration regenerated as `0017_candidate_steps.sql` (sha256 63f15e2cce3a622fe3032ad90216b99075ad75298c644de76a1f4335b2578bea); `meta/0016_snapshot.json` restored from main; snapshot chain checked; no drift. Expand only: three new tables.
- Verification: typecheck and lint clean; `npm test` 556 passed, 31 skipped (`migrations.test.ts` sandbox-only failure); e2e 22/22.
