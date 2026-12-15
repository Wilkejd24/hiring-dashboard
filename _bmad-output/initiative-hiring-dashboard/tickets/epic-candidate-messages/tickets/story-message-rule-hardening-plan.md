---
title: 'Message-rule hardening'
type: feature
ticket: '5'
created: '2026-12-15'
status: in-review
baseline_revision: 'f5f378cfaeff0b2da9dae5c0e746d883e986e708'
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
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/epic-candidate-messages-retrospective.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/tickets/story-message-rule-hardening.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E05-REQ-41, E05-REQ-42, E05-REQ-43, E05-REQ-44, E05-REQ-45, E05-REQ-46, E05-REQ-47, E05-REQ-48, E05-REQ-49, E05-REQ-40; OKR-2; INV-5, INV-9

**Problem:** The Epic 5 retrospective found six cross-story rule gaps (F-R1..F-R6) that miscount who was told or contacted, or let a candidate receive the wrong or a second decision email; and a wrong logged contact can't be corrected (D12).

**Approach:** Tighten the shared rules in `src/comms` (contact, told, retry, batch eligibility, default template, imported decisions) so every surface reads them the same way, and add a Correct action on logged contacts for the logger or an admin, with a reason and history.

## Boundaries & Constraints

**Always:** INV-5 (last contact means the church was in touch). INV-9 — every correction, refusal and send is audited; details hold ids and enums only, never reasons or notes. D11 stays (one batch per outcome). A person presses Send for every message. Story 6.10's retry rules stay; this story only adds refusals.

**Never:** edit a logged contact's way or note; delete logged contacts; change Epic 4's sending; per-outcome default-template settings (later).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E05-REQ-41 | Applicant link | Open, created 20 days ago, Sent `applicant_link` today | Flagged, 20 days | — |
| E05-REQ-41 | Step sent | Sent `step_sent` yesterday | Not flagged, 1 day | — |
| E05-REQ-42 | Reopened then hired | Declined, Sent decision, reopened, Hired | Readout: untold; batch Hired lists them; profile prompt shows | — |
| E05-REQ-42 | Early tick | Logged decision before any outcome; later Declined | Untold for that decision | — |
| E05-REQ-42 | Back-dated after decision | Declined Mon; on Tue a contact is logged dated last Fri as the decision | Told, within 5 business days | — |
| E05-REQ-43 | Late retry | Failed decision; candidate then told (batch Sent) | Retry refused "This candidate was already told."; card shows no Try again | — |
| E05-REQ-43 | Outcome changed | Failed decision; application reopened | Retry refused "The decision changed since this message." | — |
| E05-REQ-44 | Unconfirmed | Decision Sending ≥10 min | Batch lists it without a tick: "Check their profile"; server skips it if sent | — |
| E05-REQ-45 | Default missing | "Welcome aboard" retired | Hired batch and after-hire prompt: no template, empty subject and body | — |
| E05-REQ-46 | Imported decided | `origin = imported`, `decided_at` before `created_at` | Not in readout counts nor batch | — |
| E05-REQ-47, 48 | Correct | Logger changes date with reason; admin flips decision tick | Saved; history "corrected a logged contact: date Dec 3 → Dec 1" with the reason; flag and readout use the new values | Same values → nothing recorded |
| E05-REQ-47 | Limits | Reason empty or 1,001 chars; date in the future or over a year back | Field errors | — |
| E05-REQ-49 | Others | Another hiring manager (not the logger); an interviewer | Refused and recorded (rule `not_logger`) | — |

</frozen-after-approval>

## Code Map

- `src/comms/contacts.ts` `lastContactOf` (~L118) and `staleCountByRoleTx` — Sent query counts any kind; restrict to `update`, `decision`, `step_sent`, `acknowledgment`.
- `src/comms/decisions.ts` `decisionStates`, `needsDecisionTx`, `decisionReadoutTx`, `checkDecisionTx` — told evidence: Sent decision with `created_at >= decided_at`; logged decision with `decision_marked_at >= decided_at` (its told date stays `contacted_on`); exclude imported applications decided before `created_at`; unconfirmed rows not sendable.
- `src/comms/messages.ts` `prepareRetryTx`, `listMessagesTx` (`retryable`/`resendable`) — decision kind: refuse when told (same rule) or the application's outcome/decision time changed since the message's `created_at`.
- `src/comms/model.ts` `defaultDecisionTemplate` — no fallback to another template; return null.
- `app/(staff)/roles/[roleId]/decisions/decision-batch.tsx`, `messages-card.tsx` — unconfirmed rows unselectable; null default → empty draft; prompt uses the server's told.
- `src/comms/schema.ts` `loggedContact` — add `decision_marked_at timestamptz` (set when logged as decision, or when a correction turns the tick on; null when off); history kind `contact_corrected` in `src/hiring/model.ts`.
- `src/access/messages.ts` — new `correctContact(actor, contactId, input)`: `message.send` + domain rule (logger or admin, else `NotPermittedError("not_logger")`); event `contact.corrected` with ids and changed field names.
- Messages card: "Correct" on a logged contact for the logger or an admin → dialog (date, decision tick, reason).
- Migration: generate; rename to the next free number after merging origin/main (main is at 0025; Epic 6 may take 0026); fresh `when` later than every journal entry (CI guards order); backfill `decision_marked_at = created_at` where `is_decision`; `ALTER TYPE application_history_kind ADD VALUE 'contact_corrected'`. Expand only.

## Tasks & Acceptance

**Execution:**
- [x] Rules in `src/comms` (contacts, decisions, messages, model) with integration tests for every matrix row.
- [x] Schema + migration (column, backfill, history kind).
- [x] Correct a logged contact: access function, server action, dialog, history text.
- [x] UI: batch unconfirmed rows, empty default draft, prompt from server's told.
- [x] e2e: reopened-then-hired readout and Welcome aboard; correction shows in History.
- [x] README updates (Messages, No-contact, Close the loop, Log contact sections).

**Acceptance Criteria:**
- OKR-2: WHEN a Filled or Closed role page renders, the system shall count only candidates told for their current decision.

## Implementation Notes

- The told rule lives once in `src/comms/told.ts` (`toldEvidenceTx`, `isToldTx`), read by `decisions.ts` (readout, batch list, batch check), `messages.ts` (retry refusal, `retryable`/`resendable`/`retryBlocked`) and `listContacts` (`decisionTold`, the profile prompt). Its own file avoids a `messages.ts` ↔ `decisions.ts` import cycle. Sending/unconfirmed decision messages count only when recorded for the current decision, the same as told.
- Migration `0028_message_rule_hardening` (Epic 6 took 0026 for the purge while this was built; renumbered after merging origin/main at `6ec6a13`; `when` 1797342169572 > 0026_purge's). `drizzle-kit generate` names new files after the 0021 gap (0024, then 0025) and overwrites that snapshot; each time the snapshot was restored and the files renamed. Check `logged_contact_decision_marked` is `decision_marked_at is null or is_decision`, not an equality: the code before this migration keeps logging decisions between migrate and deploy, and those rows count from `created_at` (`coalesce(decision_marked_at, created_at)`), so expand-only holds.
- Imported decided (E05-REQ-46): left out when `origin = imported` and `decided_at <= created_at` (an import with an outcome but no date gets `decided_at` = the import's own clock, a moment before `created_at`).
- Retry (E05-REQ-43) refuses both Try again and story 6.10's confirmed Send again; `prepareRetryTx` now locks the application row too, so a retry and a batch send for one application wait for each other.
- Batch: a new result kind `unconfirmed` ("Skipped: A previous decision message wasn't confirmed. Check their profile."); the row has no checkbox and links to the profile.
- Correction: `correctContactTx` (Comms, rule `not_logger`) with the admin check read in the transaction by `correctContact` (`getActorStateTx`); the date limits apply only when the date changes. History shows only the changed parts. The dialog is its own file (`correct-contact-dialog.tsx`, retro A8).

## Plan Change Log

## Review Triage Log

## Design Notes

- "Told for this decision": a Sent decision message counts when its `created_at >= application.decided_at`; a logged decision counts when its `decision_marked_at >= decided_at`. The told time stays `sent_at` or `contacted_on` (so a back-dated logged decision recorded after the decision still counts as within, AD-29).
- Retry for decision messages: refuse when the application is told for its current decision, or when `decided_at` is null or later than the message's `created_at`.
- Correction history entry: `kind = contact_corrected`, `subject_id` = contact id, `from_value`/`to_value` = compact "date=2026-12-03;decision=no", `reason` = the reason (history may hold reasons; audit may not).

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx drizzle-kit generate` -- expected: no schema changes
- `npm test` -- expected: all pass (set `createrole_self_grant` locally; Epic 6's lock-wait test fails only in this sandbox)
- `npm run e2e -- --trace off` -- expected: all pass

## Approval

Self-approved 2026-12-15 for BMad HQ (headless); product choices from HM answers of 2026-12-15 (D11, D12).
