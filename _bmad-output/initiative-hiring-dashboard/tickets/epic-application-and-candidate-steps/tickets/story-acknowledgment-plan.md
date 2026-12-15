---
title: 'Acknowledgment'
type: feature
ticket: '5'
created: '2026-12-15'
status: done
baseline_revision: '33b8f4f9e2dcc3d09059058528e2419e067e6776'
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

**Traces:** E04-REQ-15, E04-REQ-16, E04-REQ-38, E04-REQ-40; OKR-1; INV-8, INV-9

**Problem:** Applicants are told "check your email" but no acknowledgment is sent; new applicants have no personal link until staff send a step.

**Approach:** When an application is created through the public form, queue one acknowledgment (kind `acknowledgment`) in the intake transaction through Epic 5's `queueSystemMessageTx`, with a fresh personal link redacted in storage, and send it after the response. It names the role, lists what happens next (the hiring process and the role's steps from the application's own version, marking any step already open), gives the personal link, and says replies reach the hiring manager. It replaces 4.3's interim open-on-apply step email and 4.2's repeat-application link email (a repeat gets the acknowledgment again with a fresh link). A failed send shows on the profile through Epic 5's Messages card and history.

## Boundaries & Constraints

**Always:** OKR-1 (sent in the request's after-response step, within a minute); INV-8 (the link opens only this application); INV-9 (recorded by Comms; Epic 4's events keep ids, enums and counts only). The token is never stored, logged or audited (`redact`). The same public answer as before for new, repeat and refused submissions. Fixed text now (PRD D8; editable template later through Epic 5).

**Never:** a message table or send code of Epic 4's own; acknowledging candidates added by hand or imported (no email to them unless staff send a step); changing the answer of the public form.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected | Error Handling |
|----|----------|---------------|----------|----------------|
| E04-REQ-15 | New application | apply to a role with a questionnaire (open on apply) and a video step | one message kind `acknowledgment`, status sent after the after-response task; body names the role, the process, both steps (the open one marked "ready now"), a working personal link; stored copy shows "[personal link]" | — |
| E04-REQ-15 | No interim email | same | no `step_sent` message at apply | — |
| E04-REQ-15 | Repeat | same email, same role, application live | one more `acknowledgment` with a fresh link; old link still works until the new one is opened (4.2 rule); no `applicant_link` message | expired application → nothing sent (as 4.2) |
| E04-REQ-15 | Added by hand / imported | staff add or import | no acknowledgment | — |
| E04-REQ-16 | Failed send | email transport fails | message status failed; Epic 5's Messages card and history show it on the profile; the application stands | logged with `errorFields` only |
| E04-REQ-40 | Secrets | logs, audit rows, stored message | no token; no email or name in logs or audit | — |
| OKR-1 | Timing | apply | message `sent_at` − application `created_at` under 60 s in the test run | — |

</frozen-after-approval>

## Code Map

- `src/access/public.ts` -- intake: lines ~340–390 hold the repeat branch (`emailLinkTx(... "repeat_application")`) and the interim open-on-apply email (`kind: "step_sent"`, "4.5's acknowledgment replaces this"). Replace both with one `acknowledgeTx`.
- `src/access/applicant.ts` `emailLinkTx`, `LinkEmail`, `sendAfterResponse`, `canEmailLinks` -- reuse with kind `acknowledgment`; `applicant_link.issued` reason `acknowledgment`.
- `src/hiring/model.ts` `HIRING_PROCESS`; `src/hiring/steps.ts` `stepsOf` (application's own version) -- the "what happens next" text.
- `src/comms/messages.ts` `queueSystemMessageTx` (body plain text ≤ 10,000, subject ≤ 200 single line; throws `SystemMessageInputError` before SQL).
- `src/access/index.ts` -- `SystemActor` job `acknowledgment` if a separate audit job name is wanted; else keep the existing system actor used by link emails.
- Epic 5 Messages card and history already show failed messages; nothing to add there.

## Tasks & Acceptance

**Execution:**
- [x] `src/access/acknowledgment.ts` (or inside `public.ts`) -- `acknowledgmentText({roleTitle, steps, openStepIds, link})` pure; `acknowledgeTx` (issue link, queue, return `send`).
- [x] `src/access/public.ts` -- new and repeat paths call it; remove the interim step email and the repeat link email; keep the same public answer.
- [x] README: acknowledgment section; remove the interim notes from 4.2/4.3 sections.
- [x] Tests: `tests/integration/acknowledgment.test.ts` (every matrix row); update tests that expected the interim emails; e2e `apply.spec.ts`/`steps.spec.ts` open the link from the acknowledgment instead of link-again where that was a workaround.

**Acceptance Criteria:**
- OKR-1: WHEN an application is created, the acknowledgment shall reach status sent in the same request's after-response step.

## Implementation Notes

- Preview check (hiring manager, iPhone Safari, 2026-12-15): all acknowledgment (9 steps) checks passed on main (after #75/#80).

- 2026-12-15: plan approved unattended. Based on story 4.4's branch (PR #53, which is based on #50).

## Plan Change Log

## Review Triage Log

### Pass 1 (2026-12-15) — thorough: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: medium 3, low 6 kept (all patch); rejected 4. Diff reviewed against the merged 4.4 branch (4.4 + #52), so only 4.5's change was in scope.

| # | Finding (lenses) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Repeat on an application closed within 30 days gets the new-application text and "we'll email you" promises (blind, edge, intent) | medium | patch | Repeat sends whenever the link is alive. Closed → 4.2's plain link email. |
| 2 | Queue failure leaves no trace staff can see (blind, intent) | medium | patch | Savepoint rollback logs only. Audit event + `message_failed` history entry; test with a throwing queue. |
| 3 | Savepoint failure path and repeat "received"/own-version text untested (verification-gap) | medium | patch | Pre-verified. Tests added. |
| 4 | Dead outer catch with a second log name; `canEmailLinks()` called twice (blind, edge, verification-gap) | low | patch | One log name; reuse the flag. |
| 5 | Role title with a line break or >200 chars makes the subject fail (blind) | low | patch | Collapse whitespace, cap 200. |
| 6 | `HIRING_PROCESS.slice(1)` depends on order (blind) | low | patch | Explicit selector. |
| 7 | "Reply to this email" when `EMAIL_REPLY_TO` is unset (blind, edge, intent) | low | patch | Line only when set. |
| 8 | `openOnApplyTx` returns unused titles (blind) | low | patch | Return a count. |
| 9 | e2e counts emails absolutely (edge) | low | patch | Relative count. |
| 10 | Church name hard-coded (blind) | low | reject | PRD D8: fixed text now; the editable template (Epic 5) replaces it. |
| 11 | OKR-1 timing proven with tasks run by hand (blind, intent) | low | reject | The matrix asks for the test-run measure; e2e also waits ≤ 60 s on the real after-response path. |
| 12 | Link-again lost its e2e coverage (edge, intent) | false | reject | Still exercised later in `apply.spec.ts` (verification-gap confirmed lines 217–221). |
| 13 | Failed send shown only at the data layer, not the rendered card (intent) | low | reject | Epic 5 owns and tests the Messages card; this story writes the data it reads. |

## Design Notes

Subject: "We received your application for <role>". Body (plain text):

```
Thank you for applying for <role> at Christ Community Church.

What happens next:
1. We review your application. ...
(the hiring process steps)

Your steps for this role:
- About you (questionnaire) — ready now
- Intro video — we'll email you when it's time

Your application page (personal; please don't forward it):
<link>

Questions? Reply to this email.
```

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- clean
- `npm test` -- all pass (migrations.test.ts sandbox-only failure)
- `PLAYWRIGHT_BROWSERS_PATH=/tmp/claude-0/s/165866473086/scratchpad/pw npm run e2e -- --trace off` -- all pass

### Completion notes
- Based on story 4.4's branch after it merged Epic 3's #52 (4.3 → #52 → 4.4 → 4.5). No migration.
- Repeat on a closed application (link still alive) sends 4.2's plain link email, not the acknowledgment (review #1).
- A queue failure writes `acknowledgment.queue_failed` (system actor, ids and error kind) and a `message_failed` history entry; the application stands (review #2).
- Verification on the combined tree: typecheck and lint clean; `npm test` 629 passed, 31 skipped (`migrations.test.ts` sandbox-only failure); e2e 23/23; `drizzle-kit generate` no changes.
