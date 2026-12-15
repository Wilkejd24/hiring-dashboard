---
title: 'Send a message from the profile'
type: feature
ticket: '1'
created: '2026-12-15'
status: done
baseline_revision: '67e06ec'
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
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - docs/brand/DESIGN.md
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E05-REQ-01, E05-REQ-02, E05-REQ-03, E05-REQ-04, E05-REQ-05, E05-REQ-06, E05-REQ-07, E05-REQ-08, E05-REQ-09, E05-REQ-10, E05-REQ-11, E05-REQ-12, E05-REQ-13, E05-REQ-14, E05-REQ-15, E05-REQ-16, E05-REQ-17, E05-REQ-40; INV-8, INV-9

**Problem:** The hiring manager has no way to email a candidate from the app, so updates and decisions go out from personal inboxes and are not on the record (AD-7, OKR-2).

**Approach:** A Comms module with `message` and seeded `message_template` tables; a Messages card on the profile with a Send message dialog (template → server-filled draft → edit → Send). Sending records the row first, calls Resend outside the transaction with the message id as idempotency key, then settles Sent or Failed (AD-25). Failed messages can be retried.

## Boundaries & Constraints

**Always:** INV-8 — the recipient is always the application's own person's email, read in the create transaction. INV-9 — every create, settle and retry records an audit event; refusals are recorded. Audit details and log lines hold ids, enums and counts only, never addresses, subjects or bodies. A person presses Send for every message (D1). Tests never send real email.

**Never:** template editing (5.2); logged contacts and the 14-day flag (5.3); batch decision sends or prompts after decline (5.4); automatic sending; E04's acknowledgment flow (only the `acknowledgment` enum value is reserved).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E05-REQ-02 | Draft | Template "Application update", candidate "Sam Rivera", role "Youth Pastor", sender "Justin Wilke" | Subject/body with Sam, Youth Pastor, Justin filled in; kind from template | Unknown or retired template → not_found |
| E05-REQ-03, 09 | Send edited text | Edited subject and body | Row stored with exactly that text, to = person's email, Reply-To = sender email; capture file holds the same | — |
| E05-REQ-04 | Unfilled fill-in | Body contains `{first name}` | invalid_input naming `{first name}`; no row | — |
| E05-REQ-05 | Limits | Empty subject; 201-char subject; 10,001-char body | invalid_input with field errors | — |
| E05-REQ-06, INV-8 | Email changed | Person email changed between draft and send | Sent to the new address | — |
| E05-REQ-07 | No email | Person has no email | Card shows reason, no Send button; server returns invalid_input "has no email address" | No row |
| E05-REQ-11 | Service fails | Adapter throws | Row Failed (`failure` refused or unreachable), history `message_failed`, event `message.failed`; action returns ok with status failed | Log `message.send_failed` with error kind only |
| E05-REQ-12 | Retry | Failed row, or Sending row > 10 min old | Same row, attempts+1, same idempotency key, event `message.retried`, then settles | Fresh Sending or Sent row → invalid_input "already sent" |
| E05-REQ-40 | Interviewer | Interviewer sends or retries | forbidden; `refused` event recorded; interviewer still sees the Messages card | — |
| E05-REQ-17 | HTML | Body `<b>hi</b>` + two paragraphs | HTML escapes `<b>`; two `<p>`; text part equals body | — |

</frozen-after-approval>

## Code Map

- `src/platform/email.ts` -- add optional `replyTo`, `idempotencyKey`; return `{ id }`; capture transport writes them too.
- `src/hiring/model.ts` -- add history kinds `message_sent`, `message_failed`, `contact_logged` (5.3 uses the last).
- `src/hiring/history.ts` -- reuse `appendHistoryTx`.
- `src/hiring/moves.ts` `listHistoryTx` -- map new kinds (to = message kind label).
- `src/access/index.ts` `withAccess`, `assertAccess`; `src/access/roles.ts` `permissionFirst`, `hiringResult`.
- `src/core/audit.ts` `recordAuditEvent` -- used by the settle step (actor = sender, not permission-gated, AD-25).
- `src/core/log.ts` `errorFields` -- for failure logs.
- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` -- mount MessagesCard (right column, above Notes).
- `app/(staff)/roles/[roleId]/applications/[applicationId]/history-card.tsx` -- describe new kinds.
- `app/(staff)/roles/ui.tsx` -- `Dialog`, buttons, `ErrorBox`, `announceSaved`.
- `drizzle.config.ts` -- add `./src/comms/schema.ts`.
- `eslint.config.mjs` -- add `src/comms/**` to the not-access rule.
- `tests/integration/helpers.ts` -- reset must clear new tables (check how it truncates).

## Tasks & Acceptance

**Execution:**
- [ ] `src/comms/schema.ts` -- enums `message_kind`, `message_status`; tables `message_template`, `message` per arch-epic.
- [ ] `db/migrations/0012_messages.sql` (+ snapshot, journal) -- generated, plus seed INSERTs of 5 templates with fixed ids and the 3 history enum values.
- [ ] `src/comms/fill-ins.ts` -- `FILL_INS`, `fillTemplate`, `unfilledFillIns`.
- [ ] `src/comms/email-body.ts` -- `messageEmail(to, subject, body, replyTo)` → EmailMessage with branded escaped HTML.
- [ ] `src/comms/messages.ts` -- `listTemplatesTx`, `draftMessageTx`, `createMessageTx`, `settleMessageTx`, `prepareRetryTx`, `listMessagesTx`; Zod `messageSchema`.
- [ ] `src/access/messages.ts` -- `listMessageTemplates`, `draftMessage`, `sendMessage`, `retryMessage`, `listMessages`.
- [ ] `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx` + server actions in `app/(staff)/roles/message-actions.ts`.
- [ ] Profile page, history card, model, moves.ts history mapping.
- [ ] Tests: `tests/integration/messages.test.ts`, `tests/integration/message-email.test.ts`, e2e `tests/e2e/messages.spec.ts`.
- [ ] README: Messages section; layout lines.

**Acceptance Criteria:**
- E05-REQ-13: WHEN a profile is opened, the system shall list its messages newest first with kind, subject, status, sender and time, and show the full text on request.
- E05-REQ-14: WHEN a message is Sent or Failed, the system shall add a history entry without its text.
- E05-REQ-16: WHEN migrations run on an empty database, the system shall hold the five starter templates.
- INV-9: WHEN any message action runs, the system shall record its audit event with no address, subject or body in details.

## Implementation Notes

- 2026-12-15: implemented by a coding subagent from this plan; review fixes by the same agent (Review Triage Log pass 1).
- Coordinator additions outside the frozen intent (BMad HQ, agreed with the Epic 4 builder): `queueSystemMessageTx` in the caller's transaction with `send()` after commit; kinds `applicant_link` and `step_sent`; `redacted` column and AD-30; `EMAIL_REPLY_TO`; `SystemMessageInputError` thrown before any SQL; system actor job `comms`.
- Migration renumbered to `0012_messages` after merging main (`0011_wipe_applicant_data`, PR #33). `drizzle-kit generate`: no schema changes.
- Split for BMad HQ: PR 5.1a = foundation (schema, migration, `src/comms`, `src/access/messages.ts`, email adapter, history text, integration tests, README); PR 5.1b = Messages card, Send dialog, server actions, profile page, e2e.
- `tests/integration/migrations.test.ts` needs `createrole_self_grant='set, inherit'` on the local `hd` role (not a superuser here); set for the run and reset after. Not a code change.
- Verification (2026-12-15, on the merged tree): typecheck and lint clean; `npm test` 36 files, 473 passed; `npm run e2e -- --trace off` 17 passed (Chromium 1243 via a scratch `PLAYWRIGHT_BROWSERS_PATH` symlink). The 5.1a branch alone: `npm test` 473 passed.
- Not yet checked against real Resend: the deployed-preview check is the hiring manager's (story Verify line).

- **Preview check, 2026-12-15 (hiring manager, Safari):** all three Send dialog checks passed on the live app after #37 (`99b1ef2`) and #38 (`b7267b8`) deployed: a send to their own address arrived from `jobs@mail.ccconbell.com` with the edit, and Reply went to them; switching templates asked before replacing an edit; no Send button for a candidate with no email or for an interviewer. Live settings: `EMAIL_FROM` = `jobs@mail.ccconbell.com`, `EMAIL_REPLY_TO` = `jobs@ccconbell.com` (set by BMad HQ).

## Plan Change Log

## Review Triage Log

### Pass 1 (2026-12-15) — lenses: blind-hunter, edge-case-hunter, verification-gap, intent-alignment

Counts: high 2, medium 9, low 10, false 1, rejected low 3, deferred 1. Every patch was re-engaged to the implementer as one batch.

| # | Finding (lens) | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Every Resend error stored as `refused`; SDK returns `application_error` for network failures, so `unreachable` never happens (blind, edge, vgap) | high | patch | `resend@6.44.0` `fetchRequest` returns `{error}`, never throws. Map only 4xx except 409/429 to refused. |
| 2 | Reply-To, idempotency key and error mapping never reach a test (vgap, pre-verified) | high | patch | New `tests/integration/email-adapter.test.ts` with a mocked `resend`. |
| 3 | Retry after a refusal reuses an idempotency key Resend may replay (blind) | medium | patch | Resend docs (read 2026-12-15) don't say whether errors are replayed. New `idempotency_key` column; refused → new key, unreachable/stale → same key. |
| 4 | Late first attempt can settle a row a retry re-armed (edge, vgap) | medium | patch | `settleMessageTx` matched status only; now also `attempts`; race test added. |
| 5 | Settle failure after delivery untested; row stays Sending with no explanation (vgap, edge, blind) | medium | patch | Test via mocked history writer; card shows "Not confirmed" for Sending > 10 min. |
| 6 | System send with over-long text aborts E04's whole transaction on a CHECK (blind, edge) | medium | patch | Validate before any SQL; throw `SystemMessageInputError`. |
| 7 | Two tabs or a reload send twice (blind) | medium | patch | Client-generated message id; a repeat returns the existing row. |
| 8 | Template switch overwrites edits; late draft answer wins (blind) | medium | patch | Stale answers ignored; confirm before replacing edits. |
| 9 | Cancel/Escape during Send allows a second send (edge) | medium | patch | Disabled while sending. |
| 10 | Retired template accepted by send (blind, edge) | medium | patch | Same active check as draft; test. |
| 11 | No CHECK ties `failure` to `status` (blind) | medium | patch | CHECK added in 0012. |
| 12 | Subject may hold line breaks (blind, edge) | low | patch | Refused with a field message. |
| 13 | Copy errors ("Only the hiring manager", "under 200", "Sent automatically" on failed) (blind) | low | patch | Corrected. |
| 14 | Textarea has no maxLength (blind) | low | patch | Added. |
| 15 | Field errors on kind/template show nothing highlighted (edge) | low | patch | Message shown. |
| 16 | Announce text for a `sending` result (edge) | low | patch | Per-status text. |
| 17 | Draft failure / "No template" leaves a stale template id (edge) | low | patch | Select reset on failure. |
| 18 | Whitespace-only lines leave a stray `<br>` (edge) | low | patch | Split regex; unit test. |
| 19 | Profile loads three lists one after another (blind) | low | patch | `Promise.all`. |
| 20 | Leaked never-resolving promise in the stale-retry test (blind, vgap) | low | patch | Deferred resolved in-test. |
| 21 | `senderTx` assumes the user row exists (blind) | false | reject | `withAccess` re-reads the active user row in the same transaction before `run`. |
| 22 | Kind labels duplicated in `src/hiring/moves.ts` (blind) | low | reject | Lint forbids Hiring → Comms; the copy is five strings; a drift shows in the history card test. |
| 23 | Braces inside a role title or name make a draft unsendable (blind, edge) | low | reject | Unlikely in church role titles; fix would add escaping complexity. |
| 24 | Retried message names the original sender on the card and the retrier in history (blind) | low | reject | By design: `sent_by` is the author, history/audit name who acted; documented in README. |
| 25 | Stale Sending retried after 24 h may deliver twice (edge) | maybe-false | defer | Needs the Worker cut off and no retry for a day; recorded in deferred-work. |
| 26 | Intent alignment: system-send path, extra kinds and 5.2/5.3 schema reach past the frozen Never list (intent) | — | accept | Added on the coordinator's request for Epic 4 (arch-epic "Contract offered to E04", AD-30); not wired to any caller; nothing sends without a person in this story. |

## Design Notes

- Settle step (AD-25) runs in its own transaction with `recordAuditEvent` directly (actor = sender): a demotion between create and settle must not leave a delivered message marked Sending.
- `failure` codes: `refused` when Resend returns an error object; `unreachable` when the call throws. Resend's error text may contain the address, so only the code is stored and logged.
- The dialog fetches the draft through a server action (`draftMessageAction`), so fill-ins use server data; the client never fills placeholders.
- Retry staleness: 10 minutes (`STALE_SENDING_MS`).
- Starter templates live once in code (`src/comms/starter-templates.ts`: fixed ids, name, kind, subject, body) and are copied into the migration's INSERTs; a test compares a freshly migrated database with the constant. `tests/integration/helpers.ts` `resetDatabase` truncates `message`, `message_template` too (TRUNCATE … "user" CASCADE would clear templates anyway, since `created_by` references `user`) and re-inserts the starters through `ownerDb()`. The e2e global setup does the same if it truncates.
- Seed text (starters, plain and warm, signed `{sender name}`, Christ Community Church): Application update (update), Next step (update), Not moving forward (decision), Position filled (decision), Welcome aboard (decision).
- Fill-in values: `{first name}` = first word of person name; `{full name}`; `{role title}`; `{sender name}` = sending user's name. Matching is exact text inside braces, case-sensitive.
- Messages card: right column above Notes, `order-1` on mobile stacking like Notes; status badge Sent / Sending… / Failed (+ Try again for `message.send` holders); "Show message" toggles full text (pre-wrap, plain text). Send button only with `message.send` and an email address; otherwise a one-line reason.
- e2e: Chromium is pre-installed (README "Checks"; earlier plans used a scratch `PLAYWRIGHT_BROWSERS_PATH` symlink to `/opt/pw-browsers`); the e2e server runs with `EMAIL_TRANSPORT=capture`.

## Verification

**Commands:**
- `npm run typecheck && npm run lint` -- expected: clean
- `npx vitest run tests/integration/messages.test.ts tests/integration/message-email.test.ts tests/integration/audit-permanent.test.ts tests/integration/migrations.test.ts` -- expected: pass
- `npm test` -- expected: all pass
- `npm run e2e -- --trace off tests/e2e/messages.spec.ts tests/e2e/profile.spec.ts` -- expected: pass
- `npx drizzle-kit generate` after the migration -- expected: "No schema changes"

## Approval

Self-approved 2026-12-15 for BMad HQ (headless; the hiring manager asked for minimal input). Product choices follow HM-Q1..Q4, Q7 recommendations.
