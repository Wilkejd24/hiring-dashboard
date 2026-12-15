---
title: 'Apply for an open role'
type: feature
ticket: '1'
created: '2026-12-15'
status: done
baseline_revision: '6815e1c114d49d4e5334c60b08008f97327cebbd'
route: full
route_source: pinned
risk: high
review: thorough
review_source: pinned
lenses_ran: [blind-hunter, edge-case-hunter, verification-gap, intent-alignment]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-01, E04-REQ-02, E04-REQ-03, E04-REQ-04, E04-REQ-05, E04-REQ-06, E04-REQ-07, E04-REQ-08, E04-REQ-09, E04-REQ-10, E04-REQ-11, E04-REQ-12, E04-REQ-13, E04-REQ-14, E04-REQ-38, E04-REQ-39, E04-REQ-40; OKR-3; INV-3, INV-4, INV-9

**Problem:** Candidates cannot apply in the app; the hiring manager adds them by hand.

**Approach:** A public `/jobs` list and phone-first apply page per role; one multipart intake request checked cheapest first (CSRF, size, honeypot, Turnstile, rate limits, schema, files) that creates an Applied application with its documents through Epic 2's code. The confirmation says "check your email"; the acknowledgment itself is story 4.5 on Epic 5's comms.

## Boundaries & Constraints

**Always:** INV-3 (every page stays `noindex`; see Design Notes), INV-4 (process shown before Submit), INV-9 (every intake and refusal recorded; details ids, enums, counts only). The public intake never updates an existing person. Same response for new, repeat and rate-limited submissions. No applicant data or token in logs. Every query works as `hiring_app`.

**Never:** personal link and applicant page (4.2); role steps and form questions (4.3); assessments (4.4); the acknowledgment and any `message` table or `src/comms` code (Epic 5 owns them; story 4.5); changing Epic 2 add/import/upload behaviour.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-02 | Listing | Open+online, Open+off, On hold+online | Only the first on `/jobs` | — |
| E04-REQ-03 | Closed form | apply page / POST for a role not listed | "Not taking applications"; POST 404-like refusal, nothing saved | — |
| E04-REQ-08 | Apply | valid name, email, PDF resume | person, application `applied` first stage current version, document, history `applied`, `application.applied` | — |
| E04-REQ-06 | Bad file | 11 MB PDF; PNG named `.pdf`; `.txt` resume | 400 with field message naming the file | nothing stored |
| E04-REQ-09 | Same person | existing email, other name/phone | linked; person row unchanged | — |
| E04-REQ-10/11 | Repeat | same email, same role | 200 same body; `application.apply_repeated`; nothing new; stored files deleted | — |
| E04-REQ-12 | Bot | honeypot set / Turnstile `failed` | honeypot: same 200; Turnstile: 400 retryable; `intake.refused` | nothing stored |
| E04-REQ-13 | Flood | 11th from one address in an hour; 4th email+role in a day | same 200; `intake.refused` | nothing stored |
| CSRF | Cross-site | wrong `Origin` | 403 | nothing stored |
| E04-REQ-39 | Interviewer | update public fields | refused, recorded | — |

</frozen-after-approval>

## Code Map

- `src/hiring/candidates.ts` `addCandidateTx` -- reuse with `{origin:"applied", actorUserId:null, allowSamePerson:true}`; throws `HiringInputError("duplicate_application")` for repeats; `lockAcceptingRole` must also require `takes_applications` for origin `applied`.
- `src/hiring/documents.ts` `attachDocumentTx`, `storageKeyFor` -- reuse, `actorUserId: null`.
- `src/core/document-types.ts` `checkDocumentFile` -- reuse, then restrict resume/cover to pdf, docx, doc, odt and 10 MB.
- `src/access/index.ts` -- add `PublicActor`, `SystemActor` job `intake_prune`; `withAccess` keeps refusing non-users.
- `src/hiring/schema.ts`, `src/hiring/model.ts` -- role columns, history kinds.
- `src/hiring/roles.ts` `updateRoleTx` pattern -- new `updateRolePublicTx`.
- `app/internal/text-sweep/route.ts`, `worker.ts` -- cron tick: also intake prune.
- `src/http/same-origin.ts` -- CSRF check.
- `tests/integration/helpers.ts` `resetDatabase` -- add new tables.
- Do not change: staff upload route, import, `withAccess` semantics.

## Tasks & Acceptance

**Execution:**
- [x] `src/hiring/schema.ts`, `src/hiring/model.ts` -- `role.public_description`, `role.takes_applications`; history kinds `step_sent, step_submitted, step_reopened, assessment_recorded, message_failed`; `isListed(role)`.
- [x] `src/hiring/intake.ts` -- `intake_attempt` table; form schema; `checkRateTx`, `pruneAttemptsTx`, `submitApplicationTx`, `listedRolesTx`, `publicRoleTx`.
- [x] `src/platform/captcha.ts` -- Turnstile `verifyHuman` with test override.
- [x] `src/access/public.ts`, `src/access/roles.ts` -- `withPublicIntake`, `submitApplication`, `updateRolePublic`.
- [x] `app/(apply)/layout.tsx`, `app/(apply)/jobs/page.tsx`, `app/(apply)/jobs/[roleId]/page.tsx`, `apply-form.tsx`, `app/(apply)/jobs/[roleId]/apply/route.ts` -- public pages and intake route.
- [x] Setup page "Online applications" card; role list origin label already exists.
- [x] Migration via `npm run db:generate`, renumbered after main's last (`0013_public_intake.sql`).
- [x] Tests: `tests/integration/intake.test.ts`, `audit-permanent` grants; `tests/e2e/apply.spec.ts` (phone viewport).
- [x] README sections: Public application, settings `TURNSTILE_*`.

**Acceptance Criteria:**
- E04-REQ-14: WHILE the viewport is 360 px wide, the jobs and apply pages shall show no horizontal scroll and controls at least 44 px tall.
- E04-REQ-04: The apply page shall list the hiring process before the Submit button.
- E04-REQ-07: The apply page shall show the privacy notice above Submit.

## Implementation Notes

- 2026-12-15: plan approved unattended (BMad HQ brief: decide and record). Q1–Q8 still pending; built on the recommended options.

- Implementation by a subagent from this plan; scope change mid-run (BMad HQ: no message table or `src/comms` in 4.1, see Plan Change Log).
- Turnstile: `skipped` unless both `TURNSTILE_SECRET_KEY` and `TURNSTILE_SITE_KEY` are set; siteverify outage → `unavailable` → 503 retry message (review #4, #5).
- Rate limits count only submissions that pass validation; refusal audit rows capped at 20 per address per hour via `intake_attempt` kind `refused` (review #1, #2).
- Merged origin/main (0011 wipe, 0012 Epic 5 messages). Migration regenerated as `0013_public_intake.sql` (sha256 5049b52270c8049e7554a2caf3658d42e79713dd12d1b8d72252c45ddcb9d39e); drizzle-kit reused prefix 0012 and overwrote `meta/0012_snapshot.json`, which was restored from main; `drizzle-kit generate` then reports no changes. Expand-only: adds four history enum values, one table, two role columns with defaults.
- `src/access/index.ts`: `SystemActor` jobs `text_extraction | comms | intake_prune`; `Actor` adds `PublicActor`.
- Verification: typecheck and lint clean; `npm test` 475 passed, 31 skipped; `tests/integration/migrations.test.ts` cannot run in this sandbox (local `hd` role cannot `SET ROLE` its probe role under Postgres 16; same on unchanged main; CI runs it as a superuser); `npm run e2e -- --trace off` 17/17 (browser path symlinked to the installed Chromium 1243).
- Known flaky (pre-existing): `candidates.test.ts` AD-15 regex can match `555` inside a random UUID.

- **Preview check, 2026-12-15 (hiring manager, iPhone Safari):** all three apply-page checks passed on the live app after #39 (`536161c`, migration 0013 applied by CI run 49451964870): an application from /jobs with a PDF resume answered the thanks page and the candidate appeared as Applied with the resume; a second application with the same email answered the same thanks and created no second candidate; with online applications off, the apply page said it was not taking applications. The live database shows one `application.applied` and one `intake.refused`. Turnstile: the site key and secret key are both set on `hiring-dashboard-preview` as encrypted settings, and the widget shows on the apply page. The hostname and action check is going into 4.2.

## Plan Change Log

- 2026-12-15 (during implementation): BMad HQ ruled that Epic 5 owns Message, its table and `src/comms`. Removed the acknowledgment (E04-REQ-15, 16, OKR-1) and every message artifact from this plan, including the frozen block, by that renegotiation; they move to story 4.5. KEEP: the history kind `message_failed` stays in the enum list so 4.5 needs no enum migration. The implementer was told mid-run.

## Review Triage Log

### Pass 1 (2026-12-15) — thorough: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: high 1, medium 6, low 5, false 2, maybe-false 0, rejected 4. Every kept entry routed to **patch** (no intent gap; no plan-level root cause). Two patches add small state (the refusal cap, the `unavailable` result); routed as patch rather than bad_plan because the plan's design stands and the fixes are local — recorded here as a deliberate call.

| # | Finding (lenses) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Rate quota spent before validation; a stranger can post 3 junk forms with someone's email and silently block them for a day (blind, edge) | high | patch | `public.ts:201` `checkRateTx` runs before `validate()` at :207. Fix: validate first, then count. Test 3 invalid + valid 4th. |
| 2 | Anonymous refusals write unbounded permanent `intake.refused` audit rows (blind) | medium | patch | Honeypot/not_listed/turnstile/invalid refusals at `public.ts:187-210` each write `audit_event` (append-only) with no limit. Fix: per-address refusal cap; audit only while ≤ 20/hour. |
| 3 | Turnstile token not reset after non-human-check failures (blind, edge) | medium | patch | `apply-form.tsx` resets only on `human_check_failed`; tokens are single-use. Fix: reset after every non-ok answer. |
| 4 | Siteverify outage reported as a failed person check and audited as a bot (blind) | medium | patch | `captcha.ts:26,32` return `failed`. Fix: `unavailable` → 503 retry message, nothing recorded. |
| 5 | Secret key without site key refuses every submission (blind, edge) | medium | patch | No widget renders without `TURNSTILE_SITE_KEY`; token null → failed. Fix: `skipped` unless both keys are set; log misconfiguration. |
| 6 | Privacy notice promises deletion nothing performs (blind) | medium | patch | `intake-form.ts:63` "then delete it"; retention is Epic 6; PRD D4 says "at least one year". Reworded. |
| 7 | History shows "Someone uploaded" for the applicant's resume; `message_failed` ungrammatical (blind, edge) | low | patch | `history-card.tsx:81` falls back to the applicant only for `applied`. Direct correction. |
| 8 | Intake prune skipped while the text sweep fails (blind, edge) | low | patch | `text-sweep/route.ts` awaits the sweep first. Independent try/catch. |
| 9 | Route comment says other methods 404; they get 405 (blind) | low | patch | Comment-only correction. |
| 10 | Turnstile adapter network path untested (verification-gap) | medium | patch | Pre-verified. Tests added with stubbed fetch. |
| 11 | Storage-failure 503 and partial cleanup untested (verification-gap) | medium | patch | Pre-verified. Test with a failing second `put`. |
| 12 | Concurrent first submissions (unique-violation retry) untested (verification-gap) | low | patch | Pre-verified. `Promise.all` test. |
| 13 | 411 path untested (verification-gap) | low | patch | Pre-verified. Test added. |
| 14 | `invalid_input` and in-transaction `not_listed` refusal reasons never asserted (verification-gap) | low | patch | Pre-verified. Assertions added. |
| 15 | `elapsedBucket` only one value tested (verification-gap) | low | patch | Pre-verified. Pure cases added. |
| 16 | Applicants told "check your email" though no email is sent yet (blind, intent) | false | reject | The wording is BMad HQ's explicit instruction for 4.1; the email is story 4.5. The preview holds test data only (AD-12), so no real applicant waits. Noted in the PR. |
| 17 | CSRF 403, 411, 413, parse, 503 and 500 not audited (intent F1) | false | reject | INV-9 governs reads and changes of applicant data; these requests are refused before any applicant data is parsed or touched, and auditing anonymous pre-parse refusals is exactly the unbounded-growth problem of #2. Pre-parse refusals stay unrecorded by design. |
| 18 | Retry on unique violation only once (edge) | low | reject | Needs 3+ simultaneous first applications with one new email; fix adds a loop. Unlikely in everyday use. |
| 19 | Double `cleanUp()` if `recordRefused` throws after cleanup (blind) | low | reject | Deleting an already-deleted key is a no-op; requires an audit write failure. |
| 20 | Siteverify `hostname`/`action` not compared (blind) | low | reject | Tokens are bound to the widget's site key, which is configured per host; adding hostname checks adds config for an unlikely misuse. |
| 21 | New history kinds and the `link_again` attempt kind added ahead of later stories (intent H2) | low | reject | Deliberate (epic design AD-E4-9): one enum migration now so 4.2–4.5 add none, as Epic 2 did with its history kinds. No behaviour reaches them in 4.1. |

## Design Notes

- **Indexing (PRD D7, Q7 pending):** `/jobs` stays `noindex` like every page. The preview holds test data only (AD-12), and the existing INV-3 tests pin noindex everywhere. Making `/jobs` indexable is a two-line change once the hiring manager confirms Q7 and the launch check passes.
- **Turnstile unset** returns `skipped` (honeypot and limits still run); the README names the key as a launch-check item.
- **Response shape:** 200 `{ok:true}` for success, repeat, honeypot and rate refusals; 400 `{ok:false,error}` for invalid input and Turnstile failure; 403 CSRF; 404 role not listed; 413 oversize.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass
- `npx drizzle-kit generate` after the migration -- "No schema changes"
- `npm run e2e -- --trace off tests/e2e/apply.spec.ts` -- pass
