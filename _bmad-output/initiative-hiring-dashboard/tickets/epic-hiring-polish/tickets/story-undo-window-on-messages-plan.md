---
ticket: story-undo-window-on-messages
status: in-review
route: full
route_source: auto
risk: high
date: 2026-12-15
---

# Plan: Undo window on messages (9.4)

**Traces:** E09-REQ-11..17, 26, 27; INV-5, INV-9; OKR-2. Design: arch-epic AD-E9-1..4.

## Decisions (builder, recorded)

- A person's send is recorded `scheduled` with `send_after = now + 5 min`; hold 0 (dev/test env `MESSAGE_HOLD_SECONDS`, ignored in production builds) keeps the old immediate path so the existing suites stay valid.
- Cancel, Send now and release are guarded updates under row locks; the release claims 15 per tick, locking message, application and person rows, `skip locked`.
- At release a message to an archived candidate, or a decision message whose decision was made again or reopened during the hold, is Cancelled with a reason instead of sent. A decision-kind message with no decision on record still goes (the Kind choice allows it).
- The enum values are added without being used in the same migration (`status::text` in checks, non-enum partial index), because Postgres refuses that inside one transaction.
- No new history kind for cancellation (differs from AD-E9-4): the audit event and the row carry it, which keeps this lane out of `src/hiring/model.ts` and the history card.
- Not done: re-checking the sender's permission at release (a sender demoted during the hold still sends; anyone with message.send can cancel it); automatic recovery of rows a crash leaves Sending after the claim (existing Try again after 10 minutes).
