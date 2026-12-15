---
title: 'Applicant page and link hardening'
type: bugfix
ticket: '6'
created: '2026-12-15'
status: done
baseline_revision: '0e7e511f558a444c2bccd0afd8e024b391c0fd7b'
route: full
route_source: pinned
risk: high
review: 'full'
review_source: 'risk'
lenses_ran: ['blind-hunter', 'edge-case-hunter', 'verification-gap', 'intent-alignment']
review_loop_iteration: 1
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/tickets/story-applicant-page-and-link-hardening.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/epic-application-and-candidate-steps-retrospective.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - docs/decisions/adr-applicant-links-coexist-until-a-newer-one-is-opened.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-13, E04-REQ-16, E04-REQ-17, E04-REQ-18, E04-REQ-20, E04-REQ-38, E04-REQ-40; INV-8, INV-9

**Problem:** The Epic 4 retrospective confirmed three seam defects on main: the applicant page shows file names staff uploaded (F-R1); opening an older personal link ends newer links, the reverse of the hiring manager's rule (F-R2); a submission that fails after validation still uses a rate-limit slot (F-R3). Two smaller gaps: a missing `BETTER_AUTH_URL` skips the acknowledgment with no trace for staff (F-R4), and step-file cleanup logs under the intake's event name (F-R6).

**Approach:** Filter the applicant view to documents with no staff uploader; end only links issued before the opened one; count the rate-limit attempt in the save transaction (so a failed save leaves no attempt row); record the misconfigured acknowledgment like any other queue failure; pass the caller's log event to the shared cleanup helper; add the reusing-side tests.

## Boundaries & Constraints

**Always:** INV-8 (the applicant sees only their own submissions); INV-9 (refusals and failures recorded with ids, enums and counts only). The public answers (same for new, repeat and limited) do not change. Every query works as `hiring_app`. Links: issuing never ends another; opening a link ends only older ones (ADR). No token, email, name or file name in logs or audit rows.

**Never:** changing which submissions count as "valid"; a migration unless unavoidable (if one is, it takes the next free number on main at PR time, 0025 or later, with a fresh `when`); touching Epic 5's or Epic 6's code beyond call sites.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-20 | Staff document | application with applicant resume, a step result file and a staff-uploaded "Interview notes.pdf" | `/my` lists the resume and the result file only | — |
| E04-REQ-18 | Older opened after newer issued | links L1 (older), L2 (newer); open L1 | L1 opens; L2 still opens afterwards | — |
| E04-REQ-18 | Newest opened | open L2 after L1 was issued | L1 refused with rule `replaced` | — |
| E04-REQ-18 | Forwarded old link | applicant opened the newest; someone opens an older one | refused (already ended); newest still works | — |
| E04-REQ-13 | Storage failure | storage fails on 3 valid submissions for one email+role, then a 4th valid one | the 4th is saved | 503 each failure |
| E04-REQ-13 | Changed form / role closed | `form_changed` or `role_not_accepting` inside the save, 3 times, then valid | the valid one is saved | 409/404 each |
| E04-REQ-13 | Still limited | 3 saved applications for one email+role in a day, then a 4th | not saved; same answer; `intake.refused` `rate_email` | — |
| E04-REQ-16 | Missing public address | `BETTER_AUTH_URL` unset, apply | application saved; `acknowledgment.queue_failed` (error kind `misconfigured`) and history `message_failed` | log without values |
| E04-REQ-40 | Step cleanup log | assessments step upload where cleanup fails | log event is the step path's own; no applicant data | — |

</frozen-after-approval>

## Code Map

- `src/hiring/applicant-links.ts:175-181` `applicantViewTx` -- add `isNull(document.uploadedBy)` to the documents query.
- `src/hiring/applicant-links.ts:66-73` `endOtherLinksTx` -- end only links of the application with `created_at` (then `id`) before the opened link's; callers in `src/access/applicant.ts:299-308`.
- `src/access/public.ts:273-284` -- `checkRateTx` runs in its own transaction before storage. Move the rate check (lock, count, insert) into the save transaction (`withPublicIntake` run), refusing with the same `accepted()` answer when limited; or keep the early check read-only (count without insert) and insert the attempt inside the save transaction. Keep the per-address refusal cap behaviour.
- `src/hiring/intake.ts` `checkRateTx` -- split into `countRateTx` (read-only) and `recordAttemptTx`, or add a `record` flag.
- `src/access/public.ts:291,315`, `src/access/applicant.ts:144-148` `canEmailLinks`, `src/access/acknowledgment.ts` -- when `canEmailLinks()` is false for a new application, write the same `acknowledgment.queue_failed` audit event (system actor, error kind `misconfigured`) and `message_failed` history entry as `acknowledgeTx` does on failure.
- `src/access/stored-files.ts:51` `deleteStored` -- take the caller's log event name; `src/access/steps.ts:318-321` passes its own.
- README -- F-R5 rule (staff correction stays current when an applicant's resubmitted step omits that assessment); link rule wording.

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/applicant-links.ts` -- F-R1 filter; F-R2 older-only ending.
- [x] `src/hiring/intake.ts`, `src/access/public.ts` -- F-R3 rate attempt inside the save.
- [x] `src/access/public.ts`, `src/access/acknowledgment.ts` -- F-R4 misconfigured acknowledgment recorded.
- [x] `src/access/stored-files.ts`, `src/access/steps.ts` -- F-R6 event name.
- [x] Tests: `tests/integration/applicant-page.test.ts` (F-R1, F-R2 rows), `tests/integration/intake.test.ts` (F-R3 rows), `tests/integration/acknowledgment.test.ts` (F-R4), `tests/integration/assessments.test.ts` (F-R6); e2e `apply.spec.ts`: a staff-uploaded document does not appear on `/my`.
- [x] README updates.

**Acceptance Criteria:**
- INV-8: WHEN staff upload a document to an application, the applicant's page shall not list it.
- E04-REQ-18: WHEN an applicant opens an older link, every newer link of the application shall keep working.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all 3 applicant page and link checks passed on main 4059d47 (#75).

- 2026-12-15: plan approved unattended (BMad HQ ordered A1 built at once). Based on `claude/epic-4-retro` (PR #65), which holds the story ticket and the retrospective.
- 2026-12-15 build: F-R3 took the plan's second option: `checkRateTx` split into `countRateTx` (read only, before storage) and `recordAttemptTx` (lock, count, insert) run first inside the save transaction; a limit reached there or a role no longer listed throws a private `IntakeRolledBack` so the attempt rolls back with the save. A repeat (`duplicate_application`) still counts: its attempt is recorded in the transaction that writes `application.apply_repeated` and queues the acknowledgment. `endOtherLinksTx` renamed `endOlderLinksTx`. `storeUploads` takes the caller's `{storeFailed, deleteFailed}` events and `deleteStored`'s event is required. F-R4 records only for a new application (a repeat with `BETTER_AUTH_URL` missing stays log-only). Added an F-R5 test (staff correction stays current). No migration.

## Plan Change Log

## Review Triage Log

Full review (personal data, public surfaces): adversarial, edge-case hunter, verification gap + intent alignment, over the diff from the baseline (743ddc1).

| # | Lens | Finding | Decision |
|---|------|---------|----------|
| 1 | edge | A link was stamped with the request's start time, so a link issued during a long intake upload could sort after the acknowledgment link and break the ADR rule | patch: stamp at insert, test |
| 2 | edge, adversarial | Repeat path in one transaction: an error outside the savepoint gave a 500 instead of the uniform answer | patch: catch, log, answer accepted |
| 3 | edge | Misconfigured record for a new application had no savepoint, so its failure would roll back the application | patch: savepoint + log |
| 4 | edge, adversarial, intent | A repeat with `BETTER_AUTH_URL` unset recorded nothing for staff | patch: record for repeats too, test |
| 5 | edge, adversarial | Advisory locks now held for the whole save, unbounded wait | patch: `lock_timeout` 5s in the save transaction |
| 6 | verification | In-transaction limit refusal, intake `store_failed` event and repeat address count untested | patch: tests |
| 7 | verification, intent | Stale test comment; README rate-limit wording on repeats | patch |
| 8 | adversarial | Concurrent bursts from one address can all store files before the in-transaction count refuses them | defer: bounded by Turnstile; pre-diff behaviour also stored on failure paths. Revisit with an in-flight cap if abuse is seen |
| 9 | adversarial | Opening an older link no longer revokes a newer session | dismiss: the hiring manager's link rule (ADR) |
| 10 | adversarial | Concurrent open of an older and a newer link can answer 303 with a cookie refused next request | defer: low, self-correcting (applicant lands on /my/expired and uses the newer link) |
| 11 | adversarial | `misconfigured` stored in the error-kind field; no cap on repeated misconfigured rows | dismiss: one row per real application is the evidence staff need; the kind is a named constant |
| 12 | adversarial | "uploaded_by null means applicant sent it" is an implicit invariant | defer: note for any future system-attached document; INV-8 test guards today's paths |
| 13 | adversarial | `countRateTx` naming and its own transaction | dismiss: nit |

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass except the two sandbox-only files (`migrations.test.ts`, `users-concurrent-demotion.test.ts`)
- `npx drizzle-kit generate` -- no changes
- `PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/165866473086/scratchpad/pw npm run e2e -- --trace off tests/e2e/apply.spec.ts tests/e2e/steps.spec.ts` -- pass

**Results (after review patches, merged with origin/main 8fc49d3):** typecheck and lint clean; drizzle-kit no changes; `npm test` 791 passed, 31 skipped, 7 failed, all in the two sandbox-only files; e2e apply + steps specs 2 passed.
