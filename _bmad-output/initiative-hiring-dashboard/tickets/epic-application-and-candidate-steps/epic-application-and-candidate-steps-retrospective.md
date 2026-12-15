---
epic: epic-application-and-candidate-steps
date: 2026-12-15
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Retrospective — Epic 4: Application and candidate steps

## Epic summary

- **Epic:** [epic-application-and-candidate-steps.md](epic-application-and-candidate-steps.md) — 40 requirements (E04-REQ-01..40), invariants INV-3, INV-4, INV-8, INV-9, OKR-1 and OKR-3, and a `Done when`. Criteria are **declared**.
- **Tickets, in build order** (`tickets.py status`):

| Ref | Story | status / state | Plan | Delivered in |
| --- | --- | --- | --- | --- |
| 4.1 | [Apply for an open role](tickets/story-apply-for-an-open-role.md) | done / done | [plan](tickets/story-apply-for-an-open-role-plan.md) | PR #39 (`536161c`); record PR #42 |
| 4.2 | [The applicant's own page](tickets/story-the-applicants-own-page.md) | built / review | [plan](tickets/story-the-applicants-own-page-plan.md) | PR #47 (`637297b`) |
| 4.3 | [Role steps and the questionnaire](tickets/story-role-steps-and-the-questionnaire.md) | built / review | [plan](tickets/story-role-steps-and-the-questionnaire-plan.md) | PR #50 (`1bfc86d`) |
| 4.4 | [Intro video and assessments](tickets/story-intro-video-and-assessments.md) | done / done | [plan](tickets/story-intro-video-and-assessments-plan.md) | PR #53 (`febef6f`); record PR #61 |
| 4.5 | [Acknowledgment](tickets/story-acknowledgment.md) | built / review | [plan](tickets/story-acknowledgment-plan.md) | PR #54 (`c2fce7e`) |

- **Unfinished tickets (`pending_tickets`):** none. **Still at `built`:** 4.2, 4.3, 4.5 — their preview checks are not yet recorded in the plans.
- **Ranges** (`<merge>^1..<merge>`, branch-only commits; the stories were stacked branches, so main merges into them drop out):

| Story | Range | Commits | Merges (measured) | Code files | Lines added (code) |
| --- | --- | --- | --- | --- | --- |
| 4.1 | `536161c^1..536161c` | 13 | 2 (1) | 35 | 2,234 |
| 4.2 | `637297b^1..637297b` | 9 | 2 (1) | 27 | 1,681 |
| 4.3 | `1bfc86d^1..1bfc86d` | 11 | 3 (1) | 39 | 3,473 |
| 4.4 | `febef6f^1..febef6f` | 14 | 4 (1) | 39 | 3,144 |
| 4.5 | `c2fce7e^1..c2fce7e` | 11 | 5 (1) | 16 | 706 |

  "Code" leaves out `_bmad*`, the lockfile and migration snapshots. Unmeasured merges are main or sibling-story merges, counted in their own rows.
- **`tickets.py trace`:** every E04 requirement covered; no dangling covers or drift; OKR-1 → E04-REQ-15 (4.5), OKR-3 → E04-REQ-36 (4.3, 4.4). Not clean only because plans 4.2–4.5 leave the arch spine out of `context:` (F-P7).
- **Evidence inventory:**
  - **Read:** epic file, PRD, arch-epic, five stories, five plans (Implementation Notes, Plan Change Logs, Review Triage Logs, Verification), `git_evidence.py` per range, `tickets.py status/find/trace`, `_bmad-output/deferred-work.md`, PR descriptions #39 #47 #50 #53 #54.
  - **Session log:** this build session's own transcript (the session that ran Epic 4 end to end) — process findings cite it as "session".
  - **Code review:** one cross-story seam reviewer (adversarial, edge-case and verification-gap lenses over the five story diffs and main), plus one aggregate-views pass. The full multi-reviewer `bmad-review` was **not** re-run over the whole epic: each story already had a full four-lens review in its plan, so this pass is **narrowed** to seams. Every finding below was re-checked against main `6aa89a5`.
  - **Run folders:** none. **Companions opened:** arch-epic (AD-E4-1..9), PRD Decisions.
  - **Previous retrospective:** Epic 3 has none. See Previous-retro follow-through.
  - **Real applicant files:** none in the repo; all fixtures synthetic.

## Findings

Dispositions: **fix now**, **defer**, **accept**. Provenance: **Seam** = cross-story reviewer; **Agg** = aggregate views; **Retro** = this run.

### Diff-scope review (seams between stories)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-R1 | **The applicant page lists documents staff uploaded.** `applicantViewTx` returns every non-removed document on the application, with no `uploaded_by IS NULL` filter, so a staff file name (for example "Interview notes.pdf") appears under "What you sent". Breaks E04-REQ-20 and INV-8's intent ("only the applicant's own submissions"). Names only, not contents. | `src/hiring/applicant-links.ts:175-181`; `document.uploaded_by` in `src/core/schema.ts`; seam 4.2 × Epic 2 uploads; Seam (confirmed) | **Fix now** — A1. The launch check is past (banner off), so this can reach real applicants. | A story that shows applicant data must have a matrix row for data another story or epic adds to the same record. |
| F-R2 | **Opening an older link ends newer links.** `endOtherLinksTx` ends every other live link, including newer unopened ones. An applicant who opens the acknowledgment after a step email has arrived kills the step email's link; a forwarded old link can kill the applicant's newest one. The hiring manager's rule (2026-12-15) is "the old link ends when the applicant opens the new one" — not the reverse. | `src/hiring/applicant-links.ts:66-73`, called from `openApplicantLink` `src/access/applicant.ts:299-308`; seam 4.2 × 4.3 step emails × 4.5 acknowledgments; Seam (confirmed) | **Fix now** — A1: end only links created before the opened one. | Write decision rules as testable statements with both directions ("opening an older link leaves newer links working"). |
| F-R3 | **A failed save still uses a rate-limit slot.** `checkRateTx` inserts the attempt before files are stored and before the save transaction. A storage 503, a late `form_changed`/`invalid_input` from form answers, or `role_not_accepting` each spend one of 3 per email+role per day; after enough failures a real applicant is told "Thanks" and nothing is saved. | `src/access/public.ts:273-284`; `saveFormAnswersTx` in `src/hiring/steps.ts:118`; seam 4.1 × 4.3 × 4.4; Seam (confirmed) | **Fix now** — A1: count the attempt inside the save transaction, or release it on failure. | When a later story adds a refusal after an earlier story's counter, the later story's matrix tests the counter. |
| F-R4 | `BETTER_AUTH_URL` missing → the acknowledgment is skipped with only a log line; nothing on the profile. | `src/access/public.ts:291,315`; `canEmailLinks` `src/access/applicant.ts:144-148`; Seam (confirmed) | **Fix** with A1 (record `acknowledgment.queue_failed`/`message_failed` as for other queue failures). | — |
| F-R5 | Ask again on an assessments step supersedes only `source = 'step'` results; a staff correction of an earlier step result stays live if the applicant leaves that assessment out. | `supersedeStepResultsTx` `src/hiring/assessment-results.ts:124-131`; seam 4.3 × 4.4; Seam (confirmed) | **Accept**: a staff correction is the hiring manager's own record; keeping it is defensible. Record the rule in the README with A1. | — |
| F-R6 | Partial-upload cleanup on the assessments step logs under `intake.orphan_delete_failed`. | `src/access/stored-files.ts:51`; Seam (confirmed) | **Fix** with A1 (pass the caller's event name). | — |
| F-R7 | Body cap 30 MiB is below the sum of the per-file caps. | `src/hiring/intake-form.ts:24,36`; both routes; Seam (confirmed) | **Accept**: deliberate (Worker memory, 4.4 review #4); the message names the total and the browser checks it first. | — |
| F-R8 | **E06 purge scope.** No new table cascades; deleting an application needs `step_submission` → `candidate_step`, `application_form_answer`, `assessment_result`, `applicant_link`, Epic 5 `message` rows; `assessment_result.document_id` blocks deleting documents. The arch-epic purge list omits `application_form_answer`. | `src/hiring/schema.ts` (new tables); arch-epic "Data and migrations"; `_bmad-output/deferred-work.md` (4.2 #16); Seam | **Defer** to Epic 6 retention/purge — A4. | Every epic's design lists its tables for E06 in one place, and E06 has a test that purges an application with every child row. |
| F-R9 | A repeat application does more work after the transaction than a new one; response time could hint which it was. | `src/access/public.ts:338-353` vs `312-316`; Seam (plausible) | **Accept**: low value to an attacker at this volume; rate limits apply. | — |
| F-R10 | Missing reusing-side tests: older link opened after a newer one; applicant view with a staff document; current result after a staff correction; rate slot after `form_changed`/storage failure. | tests/integration/*; Seam (confirmed) | **Fix** with A1. | Same as F-R1. |

**Seams checked and clean** (re-checked on main): INV-8 on every `/my/steps` path; issuing a link never ends another; token redaction in all three message kinds; no stage, rating, notes or staff names on `/my`; 4.1 intake order intact after 4.3–4.5; acknowledgment savepoint keeps the application; audit details ids/enums/counts only; file type, size, private storage, cleanup and text extraction on intake and step paths; staff record/correct permission.

### Aggregate views

| View | Result | Source / scope |
| --- | --- | --- |
| Architecture delta | Lint and typecheck clean; no import cycles. Not caught by lint: `src/platform/captcha.ts` imports `src/core/log` (platform → core, precedent `platform/db.ts` → `core/schema`); a staff page imports `app/(apply)/assessment-fields.tsx`; `src/access/assessments.ts` and `applicant.ts:197` run SQL directly instead of through a hiring function. **Accept** the first two (note them); **defer** the access-layer SQL to A3. | Agg; import graph script (madge not installed — narrowed) |
| Duplication map | Token make/hash duplicated with Epic 3 (`src/hiring/applicant-links.ts:21-37` vs `src/core/review-session.ts:59-73`); `toHex` four times; HMAC key import three times; two near-identical refusal recorders (`public.ts:96-110`, `applicant.ts:162-176`); route preambles (origin, length, `cf-connecting-ip`) in three routes; assessment field parsing in two routes. Link emails and drafts already consolidated. **Defer** — A3. | Agg |
| Size growth | `steps-editor.tsx` 546 lines, one component (~386 lines, 9 states); `src/hiring/steps.ts` 493 lines (setup, form answers, state machine, submissions, two views); `src/access/applicant.ts` 409 lines (URLs, cookies, emails, gate, routes); `submitApplication` ~128 lines. **Defer**: split when next touched (A3). | Agg; `wc -l` on main |
| Pattern divergence | Public/applicant entry points return HTTP-shaped answers (by AD-E4-3); link again writes audit inline rather than through `withPublicIntake` (AD-E4-1 said it would); six audit events not named in AD-E4-9; `src/hiring/answers.ts` is hand-written checks like `assessments.ts` but unrecorded. **Accept** with spec reconciliation (A2). | Agg |

### Spec-to-implementation reconciliation

| # | Finding | Source | Disposition |
| --- | --- | --- | --- |
| F-S1 | **As-built differs from the PRD wording**, each change recorded in a plan: REQ-17 ("one link" → several unopened links coexist); REQ-10 (repeat gets a fresh acknowledgment, or the plain link email when closed); REQ-11 (Turnstile 400, outage 503, `form_changed` 409 are not the shared answer); REQ-12 (Turnstile skipped unless both keys set; hostname/action check added); REQ-13 (only valid submissions count); REQ-36 (list shows a count, not each state); REQ-37 (`assessment_recorded` for staff only); REQ-38 (views once per link per hour; refusals capped at 20 per address per hour; pre-parse refusals unaudited). | Plans' Review Triage Logs and Plan Change Logs; Agg | **Fix now (spec reconciliation)** — A2. |
| F-S2 | **D7 not built:** `/jobs` stays `noindex` pending the hiring manager's Q7. | `next.config.ts:5`, `app/robots.ts`; 4.1 plan Design Notes | **Accept** until Q7 is answered. |
| F-S3 | Plans 4.3 and 4.4 name migrations `0017_candidate_steps` / `0018_assessment_results`; main has `0019_candidate_steps` and `0020_assessment_results`. | `db/migrations/`; `e99adfb`, `7653e1d` | **Accept** (a done ticket's files are not edited); recorded here. |
| F-S4 | Q1 and Q4–Q8 (PRD D1, D4–D8) still "recommended, pending confirmation". | PRD Decisions | **Defer** to the hiring manager's answers (BMad HQ has them out). |

### Process (from the plans, commits, PRs and this session)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-P1 | **Migration numbering churned across parallel epics, and once nearly lost a migration.** 4.1's migration went 0011 → 0013; #39 merged while Epic 3's #40 also held 0013; #52 (Epic 3, 0018) merged before #50 (4.3, 0017), so the migrator — which applies only entries with a later journal `when` — would have skipped 0017 silently on the live database. Caught by BMad HQ; fixed by renumbering to 0019/0020 with a later `when` and a hand-built snapshot. | Session; `e99adfb`, `7653e1d`; CI run 49529722491 (0019 applied) | **Fix now** — A5. | A CI check that fails when the journal's `when` values are not strictly increasing, or when a pending migration's `when` is older than the newest applied one. Epic 2's A6 (name migration order in parallel plans) did not reach across epics. |
| F-P2 | **Ownership clash found mid-build.** The arch-epic planned a minimal `message` table in 4.1 "unless Epic 5 merges one"; Epic 5 already owned it. BMad HQ ruled mid-implementation; 4.1 was rewritten in flight and the acknowledgment became story 4.5. | arch-epic AD-E4-5 (first version); 4.1 Plan Change Log; session | **Accept** (resolved). | Before an epic's design claims a table or module, check the spine's contract index and sibling epics' designs; ask BMad HQ at refinement, not at build. |
| F-P3 | **A usage limit and a machine restart lost a patch run** (4.3 review patches redone from `a82c3b7`). The repository's commit-and-push hook kept everything before that. | 4.3 plan Completion notes; session | **Accept**. Win: the checkpoint commits. | Keep the hook; commit patch progress before long subagent runs. |
| F-P4 | **Two integration tests cannot run in the cloud sandbox**: `migrations.test.ts` (Postgres 16 `SET ROLE` on a role `hd` creates) and Epic 6's `users-concurrent-demotion.test.ts` ("never waited on the lock"). Both fail the same way on plain main here; CI runs them. | Session (`npm test` on main `6aa89a5`) | **Defer** — A6. | Document the local Postgres setup that makes them pass (for example `createrole_self_grant`), or mark them CI-only with a clear skip reason. |
| F-P5 | **Shared e2e port across worktrees.** A stale e2e server from a branch run kept port 3100 after the checkout switched, and a later run on main refused to start. | Session | **Accept**. | Run one e2e at a time per machine; stop servers before switching branches. |
| F-P6 | **Wins the evidence confirms:** every story had a full four-lens review that found real defects (4.1: 15 patched, 4.2: 14, 4.3: 15, 4.4: 16, 4.5: 9); the hiring manager's Q2/Q3 answers and HQ rulings landed in the PRD, design and plans the same day; no real applicant data in the repo; preview checks recorded for 4.1 and 4.4. | Plans' Review Triage Logs; PRs #42, #61 | — | Keep. |
| F-P7 | Plans 4.2–4.5 omit the arch spine from `context:` (trace not clean). | `tickets.py trace` | **Accept**. | Copy the story's full `context:` list into the plan. |

## Behavior verification

On main `6aa89a5` in this sandbox:

- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: all pass except `migrations.test.ts` and `users-concurrent-demotion.test.ts`, which fail identically on plain main here (F-P4).
- `npm run e2e -- --trace off`: 24 passed, 2 failed, both outside Epic 4: `messages.spec.ts:155` expects "Not confirmed: this message may have reached the candidate." but the page says "Not confirmed — it may not have been sent." (Epic 5 card text, likely changed by Epic 6 story 6.10, #60); `typography.spec.ts:194` finds two roles named "Children's Ministry Director" (test data collision, likely Epic 6's safeguards spec, #62). Every Epic 4 spec (`apply`, `steps`) passed. Reported to BMad HQ.
- Deployed evidence: the hiring manager's preview checks for 4.1 (plan, "Preview check, 2026-12-15") and 4.4 (record PR #61). 4.2, 4.3 and 4.5 have no recorded preview check yet.

## Previous-retro follow-through

Epic 3 (the previous epic in build order) has **no retrospective file**, so there are no action items to follow through on — a missing file, not an empty list. For context only: Epic 2's A6 ("name the order when two parallel stories both add a migration") was applied within Epic 4's own stories but did not cover parallel epics (F-P1).

## Action items

All **proposed**; nothing was applied by this retrospective.

| # | Action | Owner | When | Source |
| --- | --- | --- | --- | --- |
| A1 | **Epic 4 hardening story:** (1) `/my` lists only documents the applicant sent (`uploaded_by IS NULL` on intake and step documents); (2) opening a link ends only links issued before it; (3) count the rate-limit attempt inside the save transaction (or release it on failure); (4) `BETTER_AUTH_URL` missing records `acknowledgment.queue_failed` and `message_failed`; (5) caller's event name for step-file cleanup; (6) the missing reusing-side tests (F-R10); README note on F-R5. Items 1–2 before more real applicants. | PO tickets it; Dev builds | Now | F-R1–F-R4, F-R6, F-R10 |
| A2 | **Spec reconciliation:** update the epic file and PRD requirement texts to the as-built (F-S1), add the six audit events to AD-E4-9, record `answers.ts` as hand-written checks, and the migration renumbering. | PO (Sofia) | With A1 | F-S1, Agg pattern divergence |
| A3 | **Consolidation (when next touched):** one token helper for Epic 3 and Epic 4 links; one `toHex`; one capped refusal recorder; one route preamble helper; split `steps-editor.tsx` and `src/hiring/steps.ts`; move access-layer SQL into hiring functions. | Dev | Next change to these files | Agg |
| A4 | **Epic 6 purge:** include every Epic 4 table and FK order (F-R8) and prune replaced `applicant_link` rows (deferred-work 4.2 #16); add `application_form_answer` to the arch-epic purge list. | PO tickets in Epic 6; Dev | Before E06 purge ships | F-R8 |
| A5 | **Migration order guard in CI:** fail when journal `when` values are not strictly increasing or a pending migration is older than the newest applied one; README note on renumbering a migration whose tables a sibling snapshot already holds. | Dev; BMad HQ | Before the next parallel migrations | F-P1 |
| A6 | Make `migrations.test.ts` and `users-concurrent-demotion.test.ts` runnable in cloud sessions, or skip them there with a clear reason. | Dev | Next test-infra change | F-P4 |
| A7 | Record preview checks for 4.2, 4.3 and 4.5 and mark them done. | HM with BMad HQ; PO | After the checks | Epic summary |

## Decision records

Four decisions passed the test (hard to reverse, surprising without context, a real trade-off, not already recorded). Approved by BMad HQ on the hiring manager's behalf (2026-12-15; the hiring manager was not watching this session) and written:

| Decision | Plan / commit | File |
| --- | --- | --- |
| Personal links coexist; opening a link ends the older ones | 4.2 plan review #1; `637297b` | [adr-applicant-links-coexist-until-a-newer-one-is-opened.md](../../../../docs/decisions/adr-applicant-links-coexist-until-a-newer-one-is-opened.md) |
| Anonymous refusals and applicant views recorded with caps | 4.1 review #2, #17; 4.2 review #2; `d293c54`, `0751661` | [adr-capped-audit-of-anonymous-refusals-and-applicant-views.md](../../../../docs/decisions/adr-capped-audit-of-anonymous-refusals-and-applicant-views.md) |
| Acknowledgment queued in a savepoint; the application always saves | 4.5 review #2; `bfba9d2` | [adr-acknowledgment-queued-in-a-savepoint.md](../../../../docs/decisions/adr-acknowledgment-queued-in-a-savepoint.md) |
| Bot check needs both Turnstile keys; an outage asks the applicant to retry | 4.1 review #4, #5; 4.2 Plan Change Log; `d293c54`, `0751661` | [adr-bot-check-needs-both-turnstile-keys.md](../../../../docs/decisions/adr-bot-check-needs-both-turnstile-keys.md) |

## Acceptance verdict

**Verdict: accepted-with-open-items** (criteria **declared**). Machine verdict, confirmed by BMad HQ on the hiring manager's behalf on 2026-12-15, with A1 to be built at once as story 4.6.

| Done when / criterion | Met? | Evidence |
| --- | --- | --- |
| A candidate applies and completes all steps with no email back and forth | Yes | e2e `steps.spec.ts` (apply → acknowledgment link → questionnaire, video and assessments steps → profile); 4.1 and 4.4 preview checks |
| E04-REQ-01..40 | Yes, with the recorded refinements in F-S1 | `tickets.py trace`; story tests; F-S1 |
| INV-3 hidden from outsiders | Yes | global noindex; `/my` `private, no-store` |
| INV-4 process clear | Yes | apply page lists process and steps before Submit (e2e bounding boxes) |
| INV-8 applicant sees own only | **Partly** — F-R1 (staff document names on `/my`) | `applicantViewTx` |
| INV-9 every access recorded | Yes, with caps by design (F-S1) | audit tests per story |
| OKR-1 acknowledged | Built (E04-REQ-15); first reading at a real hire's close | `acknowledgment.test.ts` timing; e2e |
| OKR-3 no attachments | Built (E04-REQ-36); first reading at a real hire's close | profile shows answers, links and files |

All tickets are finished (built or done). F-R1 and F-R2 are open and should be fixed before more real applicants (A1); they do not block closing the epic if the hiring manager accepts tracking them.

## Open questions

- Q1 and Q4–Q8 (PRD D1, D4–D8) await the hiring manager; Q7 decides whether `/jobs` becomes indexable.
- Is F-R1 urgent enough to pause the public form until A1 ships? It exposes staff file names, not contents, and only to that application's own applicant.
