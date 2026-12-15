---
id: 10
type: story
title: "A stuck message can't send twice"
parent: epic-records-and-safeguards
covers: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: low
---

# A stuck message can't send twice

## Description

Close the duplicate-send gap Epic 5 deferred to this epic. A message stuck "Sending" (untouched 10 minutes or more, AD-25) is retried with the same email-service idempotency key, so a lost answer never delivers twice. But Resend forgets an idempotency key after 24 hours, so a retry later than that could send the candidate a second copy. Under 23 hours a stuck message retries exactly as today; from 23 hours on, a plain retry is refused, the profile says the message may have reached the candidate, and the hiring manager sends it again only after confirming the candidate didn't receive it.

## Requirements

- **S10-REQ-01 — One limit:** The hiring dashboard shall take the safe-retry limit for a stuck Sending message from one named constant, 23 hours, beside the 10-minute stale limit, citing Resend's 24-hour idempotency-key window.
- **S10-REQ-02 — Retry inside the window:** WHEN a user with `message.send` retries a message that has been Sending for 10 minutes or more and was created less than 23 hours ago, the hiring dashboard shall send it again with the same idempotency key.
- **S10-REQ-03 — Plain retry refused after the window:** IF a user retries a message that has been Sending for 10 minutes or more and was created 23 hours or more ago, without confirming, THEN the hiring dashboard shall refuse the retry, send nothing, and say the message may have reached the candidate.
- **S10-REQ-04 — Shown on the profile:** WHILE a stale Sending message was created 23 hours or more ago, the profile's messages card shall show "Not confirmed: this message may have reached the candidate" and, to users with `message.send`, a Send again action instead of Try again.
- **S10-REQ-05 — Explicit confirmation:** WHEN a user chooses Send again, the messages card shall require them to tick "I've checked the candidate didn't receive it" before the resend can be sent.
- **S10-REQ-06 — Confirmed resend:** WHEN a user with `message.send` confirms the resend of a message Sending for 23 hours or more, the hiring dashboard shall send it with a new idempotency key `<id>/<attempts>` and record `confirmedUnreceived: true` in the `message.retried` audit event.
- **S10-REQ-07 — Nothing else changes:** The hiring dashboard shall keep Failed messages' retry and a redacted (system) message's refusal unchanged.
- **S10-REQ-08 — Refusals recorded:** IF a user without `message.send` retries or resends a message, THEN the hiring dashboard shall refuse it and record the refusal.

## Invariants & Boundaries

- Binding invariants: `INV-1` (every change goes through `src/access/` with `withAccess`), `INV-9` (every retry and resend writes one audit event with ids, enums and counts only).
- Must not change: the `message` table (no migration); the 10-minute stale rule; how Failed messages are retried and keyed; the late-answer guard (`attempts` check in `settleMessageTx`).
- Logs carry no applicant data.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Time rule | Sending at 9 min, 10 min, 22 h 59 min, 23 h, 30 h; Failed at 30 h | fresh / retry / retry / confirm / confirm; Failed always retry | Unit test |
| S10-REQ-02 | Stale Sending, last attempt 11 minutes or 22 hours ago | Retried, Sent, same idempotency key, attempts 2 | Integration test |
| S10-REQ-03 | Stale Sending, created 23 hours ago (or created 25 hours ago and last tried 2 hours ago), plain retry | Refused (`invalid_input`), nothing sent, still Sending | Integration test |
| S10-REQ-04 | Same message listed | `resendable: true`, `retryable: false` | Integration test |
| S10-REQ-06 | Confirmed resend of that message | Sent with key `<id>/2`; `message.retried` details hold `confirmedUnreceived: true`, ids and enums only | Integration test |
| Confirm misuse | Confirmed resend of a Failed or under-23 h message | Refused, nothing sent | Integration test |
| S10-REQ-07 | Redacted message Sending 23 h | Not resendable; resend refused | Integration test |
| S10-REQ-08 | Interviewer resends | `forbidden`; refused `message.retried` event recorded | Integration test |

Verify: `npx vitest run`, `npx tsc --noEmit`, `npm run lint` pass.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-records-and-safeguards/epic-records-and-safeguards.md, Notes ("Deferred in from Epic 5")
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md (retry within 24 hours does not deliver twice)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, AD-25 (Retry)

## Notes

- Decision: 2026-12-15 the recommendation sent to the hiring manager (relayed by BMad HQ): under 23 hours retry as today; 23 hours or more since the last attempt, plain retry is refused and a confirmed "Send again" uses a new key and records the confirmation. 23 hours leaves an hour's margin inside Resend's 24-hour key window.
- Decision: 2026-12-15 (builder) "last attempt" is the message's `updated_at`, which each attempt sets when it starts. The confirmed resend is recorded as `message.retried` (the existing event) with `confirmedUnreceived: true`, so the access log needs no new action.

- Decision: 2026-12-15 (builder, from review) the 23-hour window counts from the message's creation, not its last attempt, so a chain of same-key retries can never outrun Resend's 24-hour key window.
