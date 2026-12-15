---
title: 'Close the loop'
type: feature
ticket: '4'
created: '2026-12-15'
status: done
baseline_revision: 'dff5bdbbcb739ad714a11b7cbba1c8dd1515e6bf'
route: full
route_source: auto
risk: high
review: thorough
review_source: pinned
lenses_ran: [blind-hunter, edge-case-hunter, verification-gap, intent-alignment]
review_loop_iteration: 0
context:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-send-a-message-from-the-profile-plan.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-nobody-left-hanging-plan.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E05-REQ-32, E05-REQ-33, E05-REQ-34, E05-REQ-35, E05-REQ-36, E05-REQ-37, E05-REQ-38, E05-REQ-39, E05-REQ-40; OKR-2; INV-9

**Problem:** After a role closes, nothing shows who was never told the decision, and telling each one means opening every profile (OKR-2: every decided candidate hears within 5 business days).

**Approach:** A decision readout on Filled/Closed roles ("Decision messages: 4 of 6 told · 3 within 5 business days"), a **Send decision messages** screen that sends one decision template to every application still needing one (each listed with a tick, fill-ins per recipient, shared edit), and an offer to send a decision message right after Decline or Record hire on the profile.

## Boundaries & Constraints

**Always:** Each recipient gets their own `message` row through 5.1's record → send → settle path (AD-25), with their own fill-ins and their own person's email (INV-8). A person presses Send (D1). An application with a Sent decision or a logged decision is never in a batch (E05-REQ-39). Withdrew is left out of the count and the batch (D9). INV-9: `message.batch_sent` details hold the role id and counts only; each message keeps its own events.

**Never:** sending at close-out automatically; changing the close-out dialog's existing decline behaviour; a holiday calendar (AD-29).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E05-REQ-32, 33 | Readout | Filled role: 3 Declined, 1 Hired, 1 Withdrew; one Declined told by a Sent decision 2 business days after its decision; one by a logged decision | "Decision messages: 2 of 4 told · 2 within 5 business days" | — |
| AD-29 | Business days | Decided Fri 16:00 Chicago, told next Fri 09:00 | Within 5 business days; decided Fri, told the Monday after next → not within | Unit tests on the pure counter |
| E05-REQ-31 link | Failed decision | Only a Failed decision message | Still needs a decision | — |
| E05-REQ-34..37 | Batch | 3 need one: A (email), B (no email), C (adapter fails) | A Sent, B skipped "No email address", C Failed with Try again on its profile | Per-recipient; one failure never stops the rest |
| E05-REQ-35 | Fill-ins | Template with {first name} | Each recipient's own first name in their stored message | — |
| E05-REQ-36 | Shared edit | Edit subject/body once | Every recipient's message uses the edit (fill-ins still per recipient) | Unknown leftover `{…}` refused before any send |
| E05-REQ-35 | Untick | Untick B | B not sent, listed as "Not selected" | — |
| E05-REQ-39 | Re-run | Open the batch again after A was Sent | A not listed | — |
| Limits | Batch size | 101 recipients | Refused: "Send to 100 or fewer at once." | — |
| E05-REQ-38 | Prompt | Decline a candidate with an email on the profile | After the move, a "Send a decision message?" prompt opens the Send dialog with the first decision template | No email → no prompt |
| E05-REQ-40 | Interviewer | Opens the batch page or posts a batch | Refused and recorded | — |

</frozen-after-approval>

## Code Map

- `src/comms/messages.ts` (5.1) -- reuse `draftMessageTx`-style filling per recipient and `createMessageTx`/`deliverMessage`/`settleMessageTx`; add `needsDecisionTx(tx, roleId)` and `decisionReadoutTx(tx, roleId)`.
- `src/comms/contacts.ts` (5.3) -- logged decisions (`is_decision`) count as told.
- `src/access/messages.ts` (5.1) -- add `getDecisionReadout`, `listDecisionRecipients`, `sendDecisionBatch` (`message.send`; event `message.batch_sent` with roleId and counts).
- `src/access/roles.ts` `getRole` -- attach the readout for Filled/Closed roles (or load it separately on the role page).
- `app/(staff)/roles/[roleId]/role-header.tsx` -- close-out summary line; add the readout and a **Send decision messages** link for `message.send`.
- `app/(staff)/roles/[roleId]/decisions/page.tsx` (new) -- the batch screen.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx` -- after a successful decline/hire, offer the Send dialog (reuse `messages-card.tsx`'s dialog; export it).
- `application.decided_at` (`src/hiring/schema.ts`) -- decision time for the readout.

## Tasks & Acceptance

**Execution:**
- [ ] `src/comms/business-days.ts` -- pure `withinBusinessDays(from, to, n, zone)`; unit tests.
- [ ] `src/comms/decisions.ts` -- `needsDecisionTx`, `decisionReadoutTx`.
- [ ] `src/access/messages.ts` -- readout, recipients, batch send (sequential sends, each through AD-25; at most 100).
- [ ] Batch page + server action; role header readout; profile prompt after decline/hire.
- [ ] `tests/integration/decisions.test.ts`; e2e close a role → batch → readout.
- [ ] README: Close the loop section.

**Acceptance Criteria:**
- OKR-2: WHEN a Filled or Closed role page renders, the system shall show how many decided candidates were told and how many within 5 business days.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all close the loop (6 steps) checks passed.

- 2026-12-15 (BMad HQ): status set back to built. The retrospective closure marked this done, but the hiring manager's Safari preview check has not been reported yet. Mark done when it passes.

- Verification after review fixes (2026-12-15, builder session, merged with main): typecheck and lint clean; `drizzle-kit generate` no changes; `npm test` 42 files, 586 passed; `npm run e2e -- --trace off` 22 passed.
- One batch per outcome (PRD D11) decided after review finding #1.

## Plan Change Log

## Review Triage Log

### Pass 1 (2026-12-15) — lenses: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: high 2, medium 7, low 9, rejected 4. Patches sent to the implementer as one batch.

| # | Finding (lens) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Hired candidates get the rejection template: batch and after-hire prompt start from "Not moving forward" (blind, edge) | high | patch | e2e itself sent the hired Cal the decline text. Coordinator decision: one batch per outcome; Declined → "Not moving forward", Hired → "Welcome aboard". |
| 2 | 100 cap counts unticked rows, so >100 waiting can never be sent (blind, intent) | high | patch | Cap on ticked, sendable recipients only. |
| 3 | Batch page and send work on Draft/Open/On Hold roles by URL (blind, intent) | medium | patch | Refused unless Filled or Closed. |
| 4 | `revalidatePath("/", "layout")` re-renders the batch page and records a false `message.batch_opened` (blind) | medium | patch | Revalidate the role page and home only. |
| 5 | 300 ms after each send can exceed Resend's ~2/s (blind) | medium | patch | 500 ms from the start of each send; timer test. |
| 6 | No-email row forced `selected`; could send to someone never ticked if an email is added meanwhile (edge, blind) | medium | patch | Only ticked, sendable rows sent. |
| 7 | Stale Sending decision (>10 min) re-enters the batch and may be emailed twice (blind, vgap) | medium | patch | Listed with a warning, unticked by default; test. |
| 8 | Replayed id counted as sent; id of another application reads "No longer in this role" (blind, edge) | medium | patch | `repeated` result excluded from counts; mismatch skip. |
| 9 | Error after the row was created reports "Not sent" (edge) | medium | patch | Reports unconfirmed Sending. |
| 10 | Link uses decided − told; in-progress ones make it lead to "Everyone has been told" (edge) | low | patch | Based on the needs list; e2e asserts link hidden. |
| 11 | Access layer queries the message table directly (blind) | low | patch | Moved to a comms helper. |
| 12 | Prompt listener re-binds on template change; prompts after a logged decision (blind) | low | patch | Stable listener; no prompt when already told. |
| 13 | h1 → h4 on the batch page (blind) | low | patch | h2. |
| 14 | Untested: Closed-role readout, stale Sending, unticked recipient end to end, pause, DST (vgap, blind) | low | patch | Tests added. |
| 15 | roles.spec count weakened to any number (blind, vgap) | low | patch | Count tied to the listed rows. |
| 16 | Null `decided_at` on a decided application crashes the readout (blind) | false | reject | CHECK `application_decided_at_with_outcome` makes it impossible. |
| 17 | CI doesn't run Playwright (vgap) | low | reject | Pre-existing; README requires `npm run e2e` before merging. |
| 18 | e2e hard-codes a starter template id (blind) | low | reject | Seed ids are fixed by migration 0012 and compared to code in a test. |
| 19 | Business-day tests sit in the integration suite (edge) | low | reject | Vitest runs only `tests/integration`; they are pure and fast there. |
| 20 | Long batches may outlive the request (blind, edge) | maybe-false | accept | Workers bound CPU, not wall time spent waiting on fetch; stable ids make a re-press safe; 100 × 0.5 s ≈ 1 min. Recorded here. |

## Design Notes

- Batch sends run one after another in the request (2–3 hires a year, tens of candidates; Resend free plan allows ~2 requests a second): a 300 ms pause between sends. The page shows each result when the action returns.
- "Told" time = the first Sent decision message's `sent_at`, or the logged decision's `contacted_on` (end of that day, Chicago) — the earlier of the two.

- "This was the decision" ticked before the outcome (5.3 allows it): the logged decision counts as told for an application that has an outcome now; its told time is its `contacted_on` date, and a told time before `decided_at` counts as within 5 business days.
- Batch double-submit: when the batch screen loads it makes one UUID v7 per listed recipient (client side) and sends them with the batch; each recipient goes through 5.1's idempotent `createMessageTx` with that id (an id already recorded for that application returns its existing status and sends nothing). So a double click, second tab or reload never sends a recipient twice. Also skip any recipient who gained a Sent decision or a Sending decision under 10 minutes old since the screen loaded.
- Readout and recipients come from the 5.3 `logged_contact` table (`is_decision`) and 5.1 `message` (kind decision, status sent).

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/decisions.test.ts tests/integration/messages.test.ts` -- expected: pass
- `npm test` -- expected: all pass
- `npm run e2e -- --trace off` -- expected: all pass

## Approval

Self-approved 2026-12-15 for BMad HQ (headless). Product choices follow HM-Q5, Q8, Q9 (decided 2026-12-15).
