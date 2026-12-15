---
title: "Hiring polish: message hold and release (story 4)"
template: arch-epic
version: 1.0.0
status: final
created: "2026-12-15"
updated: "2026-12-15"
sources:
  - ../epic-hiring-polish.md
  - ../tickets/story-undo-window-on-messages.md
  - ../../epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
  - ../../../arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
---

# Hiring polish: message hold and release (story 4)

This is a lean design by Winston, written headless. It covers only story 4's release mechanism, as BMad HQ asked. Stories 1–3, 5 and 6 fit existing patterns and need no design document.

- **Governing decisions:** AD-7 (every message is a record), and E05's AD-25 (record first, send outside the transaction, then settle).
- **New decisions:** AD-E9-1 to AD-E9-4.

## The problem

- **The requirement:** every message a person sends waits 5 minutes as Scheduled, with Cancel and Send now. System messages go at once (E09-REQ-11 to 17, decided 2026-12-15).
- **Why the existing cron can't do it:** it ticks every 15 minutes (`*/15 * * * *`), so a 5-minute hold would really last 5 to 20 minutes.
- **What fails if the hold is missed:** decision readouts and the 14-day flag count only Sent messages, so a stuck hold leaves a candidate untold.

## Options weighed

| Option | Delay accuracy | Portability (AD-11) | Moving parts | Verdict |
| --- | --- | --- | --- | --- |
| **A. One-minute cron tick that releases due messages** | 5–6 minutes | Any scheduler can call an HTTP route | One cron string and one route; the job-token pattern exists | **Chosen** |
| B. Cloudflare Queues with `delaySeconds: 300` | About 5 minutes | Cloudflare-only; needs a paid plan and a consumer | Queue binding, consumer, retries | Rejected: locks into Cloudflare (AD-9) for one feature |
| C. Durable Object alarm per message | Exact | Cloudflare-only | A new DO class beside OpenNext's | Rejected: too much machinery |
| D. `ctx.waitUntil` plus a 5-minute timer | Unreliable: `waitUntil` is cut off after about 30 seconds | — | — | Rejected |
| E. Release on the next page load | Unbounded | Yes | — | Rejected: nobody may load a page |

## Decisions

### AD-E9-1 — One one-minute tick replaces the 15-minute cron

- **Rule:**
  - Replace `"*/15 * * * *"` with `"* * * * *"` (`TICK_CRON`) in `worker.ts` and in both `triggers.crons` lists in `wrangler.jsonc`.
  - On each tick, `scheduled` POSTs `/internal/message-release` with a `message_release` job token.
  - When `minute % 15 === 0` (UTC, from `controller.scheduledTime`), the same tick also POSTs `/internal/text-sweep`, as today.
  - Add `message_release` to `jobs` in `src/core/job-token.ts`. Keep `jobForCron` total: unknown strings still mean the text sweep.
- **Why one tick:** this keeps the account at the same number of cron triggers. There are three in all once Epic 8's reminder cron lands: tick, purge and reminders. The text sweep's 15-minute cadence is unchanged.
- **Cost:** about 1,440 tiny invocations a day. Each runs one indexed query that usually returns nothing.
- **Test:** `worker-entry.test.ts` checks the cron list and the minute-15 branch.

### AD-E9-2 — Hold is a state, with a due time

- **Schema:**
  - `message_status` gains `scheduled` and `cancelled`.
  - `message.send_after timestamptz null`.
  - Check `(status = 'scheduled') = (send_after is not null)`.
  - Partial index `message (send_after) where status = 'scheduled'`.
  - Add the enum values in their own statements (see the Epic 8 arch-epic note on enum additions).
- **Send (a person):** insert the row with `status = 'scheduled'` and `send_after = now() + interval '5 minutes'` (`MESSAGE_HOLD` constant in `src/comms/model.ts`). History `message_sent` is written at release, not at hold.
- **Send (system):** `queueSystemMessageTx` is unchanged. It goes straight to `sending`.
- **Decision batch:** each row is held the same way. "Cancel all" cancels every still-Scheduled row of that batch (rows share a `batch_id`; add the column if the batch has none today).

### AD-E9-3 — Release, Send now and Cancel are guarded updates; one of them wins

Every transition is one `update … where status = 'scheduled' … returning`. The first to commit wins, and the others see zero rows.

- **Release (the tick):**
  1. `update message set status = 'sending', updated_at = now() where id in (select id from message where status = 'scheduled' and send_after <= now() order by send_after limit 50 for update skip locked) returning id`.
  2. Then, for each returned id, outside the transaction, the existing `deliver` path with the existing idempotency key (AD-25).
- **Send now:** the same update for one id, without the `send_after` condition, then deliver.
- **Cancel:** `update message set status = 'cancelled' … where id = $1 and status = 'scheduled'`. Zero rows means "Already sent". The UI shows it, and nothing else happens.
- **Exactly once (E09-REQ-17):** the claim moves the row to `sending` before delivery. A crash after the claim leaves it in `sending`, which E05's stale-Sending retry already handles, with the same idempotency key. A second tick can't claim a row that is no longer `scheduled`.
- **Counting (E09-REQ-14):** decision readouts, Not told and the 14-day flag read only `sent`, as today. `scheduled` and `cancelled` are ignored. Confirm `src/comms/decisions.ts` and the last-contact query filter on `sent`, not on "not failed".
- **Who may cancel:** the sender, or any user with `message.send`.

### AD-E9-4 — What the UI shows

- **Scheduled:** "Sending in m:ss · Cancel · Send now". The countdown is client-side, from `send_after`. After a reload it recomputes from the server value.
- **Cancelled:** "Cancelled by {name}". History gains kind `message_cancelled`, with ids only.
- **Audit:** `message.cancelled`, `message.sent_now`, and `message_release.run {released, failed}`.

## Migration

| Story | Migration | Contents |
| --- | --- | --- |
| 4 | `<n>_message_hold.sql` | Enum values `scheduled` and `cancelled`; `send_after`; the check; the partial index; history kind `message_cancelled`; optional `batch_id` |

## Person steps

None. The cron change is code in `wrangler.jsonc`. After deploy, confirm in the Cloudflare dashboard that the Worker shows the `* * * * *` trigger on production and on preview.

## Risks

- **Ticks are skipped or delayed during a Cloudflare incident.** Messages then wait longer than 5 minutes; they still go on the next tick, and Send now remains available.
- **The tick also carries the text sweep.** A failure in one job must not stop the other: run the two POSTs independently, each with its own try/catch, as `scheduled` already does.
