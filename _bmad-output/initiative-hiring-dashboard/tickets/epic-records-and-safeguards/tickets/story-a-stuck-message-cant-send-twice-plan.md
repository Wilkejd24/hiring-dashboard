---
title: "A stuck message can't send twice"
type: bugfix
ticket: 10
created: '2026-12-15'
status: built
baseline_revision: '76a307020195ebff22df54f0bd9ab447b7f7ff7b'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, docs/brand/DESIGN.md]
warnings: []
deferred:
  - summary: >-
      Chained same-key retries can reach past Resend's 24-hour key window, because the 23-hour rule counts from the last attempt, not from the key's first use.
    evidence: |-
      A message is first sent with key = id at t0 and sticks. A plain retry at t0+22h keeps the key and resets updated_at. If that one sticks too, a plain retry at t0+25h is allowed (3h since the last attempt) and still reuses the key that Resend first saw at t0. Resend's docs say keys expire after 24 hours; whether reuse extends that window is unverified. The briefed design measures from updated_at. A fix without a migration: for key = id, measure from created_at. A key-set timestamp column would need a migration (out of scope).
    location: >-
      src/comms/model.ts retryRule; src/comms/messages.ts prepareRetryTx
    severity: medium (unverified)
---

<intent-contract>

## Intent

**Traces:** S10-REQ-01..08, INV-1, INV-9

**Problem:** A message stuck Sending is retried with the same Resend idempotency key, which Resend forgets after 24 hours, so a late retry could deliver a second copy.

**Approach:** One time rule beside `STALE_SENDING_MS`: under 23 hours since the last attempt (`updated_at`) a stale Sending retries as today; from 23 hours a plain retry is refused and a new confirmed resend (checkbox) sends with key `<id>/<attempts>`, recorded as `message.retried` with `confirmedUnreceived: true`.

## Boundaries & Constraints

**Always:** INV-1: the resend goes through `src/access/messages.ts` with `withAccess` (permission `message.send`, refusal recorded). INV-9: audit details ids/enums/counts only. Logs carry no applicant data. Failed retry, redacted refusal, late-answer guard unchanged.

**Never:** No migration. No change to Failed messages' key rule or the decision batch's `unconfirmed` handling. No new audit action name.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| S10-REQ-02 | Stale under 23 h | Sending, updated 11 min / 22 h ago, plain retry | Sent, same key, attempts 2 | — |
| S10-REQ-03 | Stale 23 h+ plain | Sending, updated 23 h ago | invalid_input "may have reached the candidate"; nothing sent; row unchanged | refusal |
| S10-REQ-06 | Confirmed resend | Same, `confirmedUnreceived: true` | Sent, key `<id>/2`, `message.retried` details `confirmedUnreceived: true` | — |
| S10-REQ-06 | Confirm misuse | confirm on Failed / under-23 h Sending | invalid_input, nothing sent | refusal |
| S10-REQ-06 | Confirm missing | confirm value not `true` | invalid_input, nothing recorded | refusal |
| S10-REQ-07 | Redacted 23 h+ | redacted Sending | not resendable; resend refused (redacted message) | refusal |
| S10-REQ-08 | Interviewer | resend | forbidden; refused `message.retried` recorded | refusal |

</intent-contract>

## Code Map

- `src/comms/model.ts` -- `STALE_SENDING_MS`; add `SAFE_RETRY_WINDOW_MS` (23 h) and a pure `retryRule(status, updatedAt, now)` → `"retry" | "confirm" | "none"` (client-safe, no db imports).
- `src/comms/messages.ts` -- `canRetry` (keep, delegate to `retryRule === "retry"`), `prepareRetryTx` (add `options.confirmedUnreceived`; return `confirmedUnreceived` in `RetryPrepared`), `MessageItem` / `listMessagesTx` (add `resendable`), error strings.
- `src/access/messages.ts` -- `retryMessage`; add `resendMessage(actor, messageId, confirmed: unknown)` sharing its body.
- `app/(staff)/roles/message-actions.ts` -- add `resendMessageAction`.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx` -- `MessageRow`: expired text + Send again button + confirm `Dialog` with checkbox.
- `tests/integration/messages.test.ts` -- existing stale-Sending test pattern (`UPDATE message SET updated_at = now() - interval …`).
- `tests/integration/message-retry-rule.test.ts` -- new pure unit test.

## Tasks & Acceptance

**Execution:**
- [x] `src/comms/model.ts` -- add constant (comment: Resend keeps idempotency keys 24 hours; 23 leaves an hour's margin) and `retryRule` -- one rule shared by server and card.
- [x] `src/comms/messages.ts` -- refuse plain retry when rule is `confirm` (`UNCONFIRMED_RESEND_MESSAGE`); with `confirmedUnreceived` require rule `confirm` else `RESEND_NOT_NEEDED_MESSAGE`; confirmed key `${id}/${attempts}`; `resendable = !redacted && rule === "confirm"`; `retryable` stays `!redacted && rule === "retry"`.
- [x] `src/access/messages.ts` -- `resendMessage`: permission-first, id check, `confirmed !== true` → invalid_input; `withAccess` action `message.retried` with details plus `confirmedUnreceived: true` only on the resend.
- [x] `app/(staff)/roles/message-actions.ts` -- `resendMessageAction(messageId, confirmed: boolean)`.
- [x] `messages-card.tsx` -- for `resendable`: text "Not confirmed: this message may have reached the candidate." and a Send again button opening a dialog with checkbox "I've checked the candidate didn't receive it"; the confirm button disabled until ticked.
- [x] tests -- unit rule test; integration cases in the matrix.

**Acceptance Criteria:**
- S10-REQ-01: The constant is defined once and used by both server and card.
- S10-REQ-04: WHILE a message is Sending 23 h+, the card shall show the not-confirmed text and Send again (no Try again) to senders.
- S10-REQ-05: WHEN Send again is opened, the confirm button shall stay disabled until the checkbox is ticked.

## Implementation Notes

- No subagent tool was available in this session, so the plan was implemented, and the quick review run, in the main session (a deviation from the full route).
- `retryRule` in `src/comms/model.ts` is the one time rule. `canRetry` delegates to it, `listMessagesTx` uses it for `retryable` and `resendable`, and `prepareRetryTx` enforces it.
- `resendMessage(actor, id, confirmed)` and `retryMessage` share `sendAgain`. `confirmed !== true` is refused after the permission check and before any write. The event is `message.retried`, and `confirmedUnreceived: true` is added only on a resend.
- UI: the card shows "Not confirmed: this message may have reached the candidate." and a Send again button. It opens the `resend-dialog` with the checkbox, and the confirm button stays disabled until the box is ticked.
- Tests: `tests/integration/message-retry-rule.test.ts` (unit); a new describe in `tests/integration/messages.test.ts` plus a redacted case; an e2e step in `tests/e2e/messages.spec.ts`. The e2e run needed `PLAYWRIGHT_BROWSERS_PATH` pointing at a scratchpad folder that symlinks the installed chromium 1243 as 1259; nothing was installed.

## Plan Change Log

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 3 findings — high 0, medium 0, low 1, false 1, maybe-false 1
- findings:
  - `[medium]` `[patched after hand-back]` Chained same-key retries can reach past Resend's 24-hour key window (the rule counts from the last attempt, not the key's first use). To settle it: check whether Resend's 24 hours run from the key's first request. If true, it is medium. Patched: the window now counts from `created_at` (the earliest first use of any of the message's keys), conservative whatever Resend's rule is; new unit and integration cases cover hour 0 / retry at 22 / stuck again at 25.
  - `[false]` `[reject]` A late answer to the hung first attempt could settle the resent message. Refuted: `settleMessageTx` matches on `attempts`; the resend bumps attempts to 2, so the old attempt's settle updates nothing. The existing late-answer test covers this.
  - `[low]` `[reject]` A redacted message stuck 23 hours shows "it may not have been sent" rather than "may have reached the candidate". Real, but rare: only system sends are redacted, and their text already says they can't be sent again. Changing it adds a branch for no action the user can take.

## Design Notes

A separate access function (not a flag on `retryMessage`) so the confirmation is an explicit argument the server validates; both share one internal helper. The event stays `message.retried` so the access log's labels need no change; `confirmedUnreceived: true` appears only on resends.

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_610 npx vitest run` -- expected: all pass
- `npx tsc --noEmit` -- expected: no errors
- `npm run lint` -- expected: no errors

## Auto Run Result

Status: built

- Summary: a message stuck Sending under 23 hours since its last attempt retries with the same key, as before. From 23 hours a plain retry is refused, and a confirmed Send again (checkbox) sends with key `<id>/<attempts>`, recorded as `message.retried` with `confirmedUnreceived: true`.
- Files: `src/comms/model.ts` (constant and `retryRule`), `src/comms/messages.ts` (rule enforcement, `resendable`), `src/access/messages.ts` (`resendMessage`), `app/(staff)/roles/message-actions.ts` (`resendMessageAction`), `messages-card.tsx` (Send again dialog), tests (unit, integration, e2e).
- Review: 0 patches, 1 deferred (chained-retry window, unverified), 2 rejected (1 false, 1 low; reasons logged).
- Follow-up review recommended: false (no patches).
- Verification: `npx vitest run` 46 files, 669 tests passed; `npx tsc --noEmit` clean; `npm run lint` clean; e2e `tests/e2e/messages.spec.ts` 2 passed.
- Residual risk: the deferred item above.

