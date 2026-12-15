---
title: 'Intro video and assessments'
type: feature
ticket: '4'
created: '2026-12-15'
status: done
baseline_revision: 'e37f51b858a9b7d31643bd80b1e5e340ebd2ece1'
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
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-role-steps-and-the-questionnaire-plan.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-25, E04-REQ-33, E04-REQ-34, E04-REQ-35, E04-REQ-36, E04-REQ-37, E04-REQ-38, E04-REQ-39, E04-REQ-40; OKR-3; INV-8, INV-9

**Problem:** Intro videos and assessment results still arrive by email; story 4.3 lets roles configure those steps but nobody can answer them.

**Approach:** Make the intro video and assessments step kinds answerable on `/my` through 4.3's step machinery; offer the fixed set of five assessments (Enneagram, DISC, Working Genius, CliftonStrengths, Other — all optional, the same for every role; hiring manager 2026-12-15) on the application form and in the assessments step; let the hiring manager record or correct a result on the profile (a correction supersedes, never edits). Results live in one table, `assessment_result` (AD-E4-7), with shapes in one Zod module (`src/hiring/assessments.ts`) shared by form, step page and staff dialog.

## Boundaries & Constraints

**Always:** INV-8 (applicant writes go through 4.2's applicant gate, scoped to the link's application); INV-9 (submissions and staff records recorded; details ids, enums, counts only — never results, notes, links or file names). A video is an `https` link only, shown to staff as a link opening in a new tab with `rel="noopener noreferrer"`; nothing is embedded or fetched (PRD D10). Result files go through Epic 2's document path (private storage, type by first bytes, staff-only 5-minute links), limited to PDF, JPEG or PNG up to 10 MB. Nothing about assessments is required.

**Never:** a per-role choice of assessments; scoring or ranking candidates by results (PRD Never); the acknowledgment (4.5); a message table or send code of Epic 4's own.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-25 | Form offers the five | any listed role | apply page shows an optional "Assessments you've taken" section with the five; leaving all blank applies fine | — |
| E04-REQ-34 | Form result | Enneagram 4 wing 5, nothing else | one `assessment_result` source `form`; profile shows it | — |
| E04-REQ-34 | Bad values | Working Genius with 3 geniuses; CliftonStrengths theme not in the 34; Enneagram 10; DISC "X"; wing not adjacent | 400 with a field message; nothing stored | — |
| E04-REQ-34 | Result file | 3 MB PDF on the form; 12 MB PNG; a .docx | PDF attached as a document linked to the result; others refused naming the file | nothing stored on refusal |
| E04-REQ-33 | Video step | send the intro video step; applicant submits `https://www.loom.com/share/x` with a note | step completed; profile shows a new-tab link and the note | `http://…`, `javascript:…`, over 2,000 chars → field message |
| E04-REQ-34 | Assessments step | send it; applicant records CliftonStrengths top 5 and a PDF | step completed; results source `step` | — |
| E04-REQ-35 | Staff record | hiring manager records DISC D/I; then corrects to I/S | first superseded, second shown; history `assessment_recorded` twice; `assessment.recorded` events | — |
| E04-REQ-36 | Profile | results from form, step and staff | one Assessments card: current result per assessment with source and date; earlier ones under "Earlier"; files open by 5-minute link | — |
| E04-REQ-39 | Interviewer | records a result | refused and recorded; interviewer reads results | — |
| INV-8 | Other application | applicant posts to another application's step | refused, nothing stored | — |
| E04-REQ-40 | Secrets | logs and audit rows | no results, notes, links, file names, token or email | — |

</frozen-after-approval>

## Code Map

- `src/hiring/steps.ts` -- `isAnswerable` (make video and assessments answerable), `submitQuestionnaireTx` pattern → generalise to `submitStepTx` by kind; `openOnApplyTx` (now opens any kind); `stepCountsTx` (all kinds count again).
- `src/hiring/answers.ts` -- shared check style for form fields.
- `src/hiring/setup-definition.ts` -- no per-role assessment key (decided); the assessments step has no list.
- `src/access/public.ts`, `app/(apply)/jobs/[roleId]/apply/route.ts`, `apply-form.tsx` -- form fields `a_<key>_<field>` and files `a_<key>_file`; route file count cap rises from 2 to 7 (resume, cover letter, 5 result files) within the 30 MiB body cap.
- `src/access/documents.ts` `uploadDocument` / `src/hiring/documents.ts` `attachDocumentTx` -- reuse for result files (`uploadedBy: null` from the applicant).
- `src/core/document-types.ts` -- add a result-file subset (PDF, JPEG, PNG; 10 MB).
- `app/(apply)/my/steps/[stepId]/route.ts`, `app/(apply)/my/page.tsx`, `questionnaire-form.tsx` -- add video and assessments forms (assessments step posts multipart; same draft rules for text fields).
- Profile `steps-card.tsx` -- video link rendering; new `assessments-card.tsx` with a Record/Correct dialog (`candidate_step.manage`).

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/assessments.ts` -- keys, labels, the 34 CliftonStrengths themes, the six Working Genius types, field schemas (all optional, at least one field to count as a result), `otherName` ≤ 80, notes ≤ 2,000.
- [x] `src/hiring/schema.ts` -- table `assessment_result` (`id`, `application_id`, `assessment`, `other_name` null, `fields` jsonb, `notes` null, `document_id` null, `source` form|step|staff, `recorded_by` null, `recorded_at`, `superseded_at` null; index application_id).
- [x] `src/hiring/assessment-results.ts` -- `recordResultsTx` (supersedes the live result of the same assessment and other-name), `resultsOfApplicationTx`.
- [x] Steps: video and assessments submission; open-on-apply for all kinds; counts for all kinds.
- [x] Intake: assessment fields and files on the form.
- [x] `src/access/assessments.ts` -- `recordAssessment` (staff), applicant submissions through `withApplicantAccess`.
- [x] Pages: apply form section; `/my` video and assessments forms; profile Assessments card with dialog; steps card video link.
- [x] Migration via `npm run db:generate`.
- [x] Tests: `tests/integration/assessments.test.ts` (every matrix row); grants; reset; e2e extension in `steps.spec.ts` (video step and assessments step at 360 px; form result shown on profile).
- [x] README: "Assessments and intro video".

**Acceptance Criteria:**
- E04-REQ-14 (carried): WHILE the viewport is 360 px wide, the apply page assessments section and the `/my` video and assessments forms shall show no horizontal scroll and controls at least 44 px tall.
- OKR-3: WHEN an applicant submits a video link or an assessment result file, the profile shall show it with no email attachment involved.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all assessment checks passed on main c2fce7e; migration 0020_assessment_results applied by CI run 49534301379.

- 2026-12-15: plan approved unattended. Based on story 4.3's branch (unmerged, PR #50).
- Implementation (2026-12-15, subagent from this plan): migration `0018_assessment_results.sql` (drizzle-kit named it 0017 and overwrote `meta/0017_snapshot.json`; renamed to 0018, snapshot moved to `meta/0018_snapshot.json`, 0017's restored from HEAD, journal tag fixed; `drizzle-kit generate` reports no changes). Expand only (one new table).
- Form fields are `a_<key>_<field>`; list fields (Working Genius groups, CliftonStrengths themes) use numbered slots (`a_clifton_strengths_themes_1..5`) and every posted slot counts, so "3 geniuses" is a field message rather than silently dropped. Field messages are keyed by field or list name.
- One step route (`POST /my/steps/<stepId>`): JSON `{answers}` (questionnaire), JSON `{kind: "intro_video", url, note}`, multipart for assessments (30 MiB cap, at most 5 files). `submitQuestionnaireTx` became `submitStepTx` by kind; a submission whose kind differs from the step's is `step_not_answerable` ("answered with a different form").
- Applicant submissions live in `src/access/steps.ts` (`submitIntroVideo`, `submitAssessmentsStep`) beside `submitQuestionnaire`, all through `withApplicantAccess`; `src/access/assessments.ts` holds only the staff `recordAssessment`. Result files are stored only after a cheap read-only check that the link works, and deleted on any refusal. Shared storing/cleanup moved to `src/access/stored-files.ts` (the public intake uses it too).
- An assessments step needs at least one result to complete. "Other" with a name and nothing else is a field message; anything else (field, notes or file) without a name asks for the name.
- History `assessment_recorded` is written for staff records only; form and step results are covered by `applied` and `step_submitted` (their files by `document_added`, now shown with the applicant's first name when the uploader is null).
- The staff Record/Correct dialog takes fields and notes, not a file: staff attach result files through the Documents card. A correction does not carry the earlier result's file; it stays under "Earlier".

## Plan Change Log

## Review Triage Log

### Pass 1 (2026-12-15) — thorough: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: medium 5, low 11 kept (all patch); rejected 7. Verbatim intent passed to lenses as a file path.

| # | Finding (lenses) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Staff Correct drops the result's file (blind, edge, intent) | medium | patch | `recordAssessment` stores `documentId: null`. Correct supersedes by id and carries the file forward. |
| 2 | Correct of "Other" with an edited name leaves two live results (blind, edge) | medium | patch | Supersede matches on name. Supersede by the corrected row's id. |
| 3 | Ask again on an assessments step leaves omitted earlier results live (blind) | medium | patch | `reopenStepTx` supersedes only the submission. Resubmission supersedes live `step` results first. |
| 4 | 30 MiB body cap vs 5–7 files of 10 MB; misleading 413 (blind, edge) | medium | patch | Keep the cap (Worker memory); correct message and browser total check. |
| 5 | Step multipart path untested (>2 MiB, 413), storage 503, extraction, Other case, staff file (verification-gap) | medium | patch | Pre-verified. Tests added. |
| 6 | CliftonStrengths gaps renumber ranks (blind) | low | patch | `slots()` compacts. Refuse gaps. |
| 7 | Multipart to a non-assessments step → wrong error; link checked twice (blind, edge) | low | patch | Validation before kind. Link and kind first. |
| 8 | Assessment fields past 60 silently dropped (blind) | low | patch | Refuse instead. |
| 9 | Named 0-byte result file silently skipped (edge) | low | patch | Refuse naming the file. |
| 10 | History "a Enneagram"; Other name missing (blind) | low | patch | Reworded; label stored at write time. |
| 11 | No DB rule for `other_name`; no index on `document_id` (blind) | low | patch | Migration not merged; regenerated in place. |
| 12 | Dead `isAnswerable` (blind) | low | patch | Removed. |
| 13 | `revalidatePath("/", "layout")` too broad (blind) | low | patch | Profile and role paths only. |
| 14 | "Notes only" label for an empty result (blind) | low | patch | "Result recorded". |
| 15 | Shapes module is not Zod (edge, intent) | false | reject | Hand-written checks shared by browser and server meet the decision's purpose (one shape module); no behaviour difference. Recorded as a deviation. |
| 16 | Notes-only and file-only results stored, against "at least one field" (edge) | false | reject | The plan's Design Notes say a result with no field, file or notes is not stored; notes or a file alone is a result. |
| 17 | Superseding applies to every source, not only staff corrections (intent) | false | reject | Intended: the newest result of an assessment is current whatever its source. |
| 18 | An empty assessments step can't be completed (intent) | false | reject | "Nothing required" means no particular assessment; a sent step needs some content to count as answered. |
| 19 | `document_added` with no uploader credited to the applicant (blind, edge) | low | reject | Only the public form and the applicant's step write null uploaders; users are never deleted and imports carry a user. |
| 20 | Array-index keys; non-JSON proxy reply in the step form (blind, edge) | low | reject | Static lists; a proxy reply already lands in the generic error. |
| 21 | REQ-39 and the 5-minute link proven at the access layer, not the UI (intent) | low | reject | The UI hides the action; the server refusal and the link expiry are tested where they happen. |

## Design Notes

- Enneagram wing must be adjacent (type ± 1, 9 and 1 adjacent). DISC primary and optional secondary differ. Working Genius: up to 2 per group, no type in two groups. CliftonStrengths: up to 5 distinct themes in order.
- "Other" may appear once per submission; its result is free text ≤ 500.
- A result with no field, no file and no notes is not stored.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass (migrations.test.ts sandbox-only failure)
- `npx drizzle-kit generate` -- no changes
- `PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/165866473086/scratchpad/pw npm run e2e -- --trace off` -- all pass

### Completion notes
- Verification: typecheck and lint clean; `npm test` 573 passed, 31 skipped (`migrations.test.ts` sandbox-only failure); `npx drizzle-kit generate` no changes; e2e 22/22 (steps.spec.ts extended: form Enneagram result on the profile, video and assessments steps at 360 px, staff record and correct DISC).

### Final verification (after review patches)
- Based on story 4.3's branch (PR #50, unmerged); main had no newer commits at PR time.
- Migration `0018_assessment_results.sql` regenerated in place by the review patches (other_name rule, document_id index); never applied outside local test databases. sha256 fd710fb26108c278e64f1a36ea41db0326685cccfd3b70aa0ee9699de5b5edac; no drift.
- typecheck and lint clean; `npm test` 580 passed, 31 skipped (`migrations.test.ts` sandbox-only failure); e2e 22/22.
- Deviation kept: `src/hiring/assessments.ts` uses hand-written shared checks, not Zod (review #15).
