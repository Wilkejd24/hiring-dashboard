---
title: 'Apply for an open role'
type: feature
ticket: '1'
created: '2026-12-15'
status: in-progress
baseline_revision: '6815e1c114d49d4e5334c60b08008f97327cebbd'
route: full
route_source: pinned
risk: high
review: ''
review_source: ''
lenses_ran: []
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E04-REQ-01, E04-REQ-02, E04-REQ-03, E04-REQ-04, E04-REQ-05, E04-REQ-06, E04-REQ-07, E04-REQ-08, E04-REQ-09, E04-REQ-10, E04-REQ-11, E04-REQ-12, E04-REQ-13, E04-REQ-14, E04-REQ-15, E04-REQ-16, E04-REQ-38, E04-REQ-39, E04-REQ-40; OKR-1, OKR-3; INV-3, INV-4, INV-9

**Problem:** Candidates cannot apply in the app; the hiring manager adds them by hand and acknowledges by email outside the app.

**Approach:** A public `/jobs` list and phone-first apply page per role; one multipart intake request checked cheapest first (CSRF, size, honeypot, Turnstile, rate limits, schema, files) that creates an Applied application with its documents through Epic 2's code and queues an acknowledgment Message sent after the response, retried by the cron.

## Boundaries & Constraints

**Always:** INV-3 (every page stays `noindex`; see Design Notes), INV-4 (process shown before Submit), INV-9 (every intake, refusal and message recorded; details ids, enums, counts only). The public intake never updates an existing person. Same response for new, repeat and rate-limited submissions. No applicant data or token in logs. Every query works as `hiring_app`.

**Never:** personal link and applicant page (4.2); role steps and form questions (4.3); assessments (4.4); editable templates (Epic 5); changing Epic 2 add/import/upload behaviour.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-02 | Listing | Open+online, Open+off, On hold+online | Only the first on `/jobs` | — |
| E04-REQ-03 | Closed form | apply page / POST for a role not listed | "Not taking applications"; POST 404-like refusal, nothing saved | — |
| E04-REQ-08 | Apply | valid name, email, PDF resume | person, application `applied` first stage current version, document, history `applied`, `application.applied`, message queued | — |
| E04-REQ-06 | Bad file | 11 MB PDF; PNG named `.pdf`; `.txt` resume | 400 with field message naming the file | nothing stored |
| E04-REQ-09 | Same person | existing email, other name/phone | linked; person row unchanged | — |
| E04-REQ-10/11 | Repeat | same email, same role | 200 same body; `application.apply_repeated`; nothing new; stored files deleted | — |
| E04-REQ-12 | Bot | honeypot set / Turnstile `failed` | honeypot: same 200; Turnstile: 400 retryable; `intake.refused` | nothing stored |
| E04-REQ-13 | Flood | 11th from one address in an hour; 4th email+role in a day | same 200; `intake.refused` | nothing stored |
| CSRF | Cross-site | wrong `Origin` | 403 | nothing stored |
| E04-REQ-15/16 | Email | send ok; send throws 3 times | `sent`; then `failed`, history `message_failed`, shown on profile | logged by `errorFields` only |
| E04-REQ-39 | Interviewer | update public fields | refused, recorded | — |

</frozen-after-approval>

## Code Map

- `src/hiring/candidates.ts` `addCandidateTx` -- reuse with `{origin:"applied", actorUserId:null, allowSamePerson:true}`; throws `HiringInputError("duplicate_application")` for repeats; `lockAcceptingRole` must also require `takes_applications` for origin `applied`.
- `src/hiring/documents.ts` `attachDocumentTx`, `storageKeyFor` -- reuse, `actorUserId: null`.
- `src/core/document-types.ts` `checkDocumentFile` -- reuse, then restrict resume/cover to pdf, docx, doc, odt and 10 MB.
- `src/access/index.ts` -- add `PublicActor`, `SystemActor` job `messages`; `withAccess` keeps refusing non-users.
- `src/hiring/schema.ts`, `src/hiring/model.ts` -- role columns, history kinds.
- `src/hiring/roles.ts` `updateRoleTx` pattern -- new `updateRolePublicTx`.
- `src/platform/email.ts` -- add optional `replyTo`.
- `app/internal/text-sweep/route.ts`, `worker.ts` -- cron tick: also message retry and intake prune.
- `src/http/same-origin.ts` -- CSRF check.
- `drizzle.config.ts`, `eslint.config.mjs` -- add `src/comms` schema and lint direction.
- `tests/integration/helpers.ts` `resetDatabase` -- add new tables.
- Do not change: staff upload route, import, `withAccess` semantics.

## Tasks & Acceptance

**Execution:**
- [ ] `src/hiring/schema.ts`, `src/hiring/model.ts` -- `role.public_description`, `role.takes_applications`; history kinds `step_sent, step_submitted, step_reopened, assessment_recorded, message_failed`; `isListed(role)`.
- [ ] `src/comms/schema.ts`, `src/comms/messages.ts`, `src/comms/acknowledgment.ts` -- `message` table; `queueMessageTx`, `claimQueuedTx`, `markSentTx`, `markFailedTx`; acknowledgment text and HTML.
- [ ] `src/hiring/intake.ts` -- `intake_attempt` table; form schema; `checkRateTx`, `pruneAttemptsTx`, `submitApplicationTx`, `listedRolesTx`, `publicRoleTx`.
- [ ] `src/platform/captcha.ts` -- Turnstile `verifyHuman` with test override.
- [ ] `src/access/public.ts`, `src/access/messages.ts`, `src/access/roles.ts` -- `withPublicIntake`, `submitApplication`, `sendMessage(s)`/`retryQueuedMessages`, `updateRolePublic`; profile messages in `getApplication`.
- [ ] `app/(apply)/layout.tsx`, `app/(apply)/jobs/page.tsx`, `app/(apply)/jobs/[roleId]/page.tsx`, `apply-form.tsx`, `app/(apply)/jobs/[roleId]/apply/route.ts` -- public pages and intake route.
- [ ] Setup page "Online applications" card; profile "Messages" line; role list origin label already exists.
- [ ] Migration via `npm run db:generate`, renumbered after main's last.
- [ ] Tests: `tests/integration/intake.test.ts`, `messages.test.ts`, `audit-permanent` grants; `tests/e2e/apply.spec.ts` (phone viewport).
- [ ] README sections: Public application, settings `TURNSTILE_*`, `REPLY_TO_EMAIL`.

**Acceptance Criteria:**
- E04-REQ-14: WHILE the viewport is 360 px wide, the jobs and apply pages shall show no horizontal scroll and controls at least 44 px tall.
- E04-REQ-04: The apply page shall list the hiring process before the Submit button.
- E04-REQ-07: The apply page shall show the privacy notice above Submit.
- OKR-1: WHEN an application is created, the message row shall reach `sent` in the same request's after-response task.

## Implementation Notes

- 2026-12-15: plan approved unattended (BMad HQ brief: decide and record). Q1–Q8 still pending; built on the recommended options.

## Plan Change Log

## Review Triage Log

## Design Notes

- **Indexing (PRD D7, Q7 pending):** `/jobs` stays `noindex` like every page. The preview holds test data only (AD-12), and the existing INV-3 tests pin noindex everywhere. Making `/jobs` indexable is a two-line change once the hiring manager confirms Q7 and the launch check passes.
- **Turnstile unset** returns `skipped` (honeypot and limits still run); the README names the key as a launch-check item.
- **Sends:** the message row is inserted `queued` in the intake transaction; `runAfterResponse` sends it; the cron sends `queued` rows older than 2 minutes (10 per run, 3 attempts). Failure after 3 attempts sets `failed` and writes history `message_failed`.
- **Response shape:** 200 `{ok:true}` for success, repeat, honeypot and rate refusals; 400 `{ok:false,error}` for invalid input and Turnstile failure; 403 CSRF; 404 role not listed; 413 oversize.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass
- `npx drizzle-kit generate` after the migration -- "No schema changes"
- `npm run e2e -- --trace off tests/e2e/apply.spec.ts` -- pass
