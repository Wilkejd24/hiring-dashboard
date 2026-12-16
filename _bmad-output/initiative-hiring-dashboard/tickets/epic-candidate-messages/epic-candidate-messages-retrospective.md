---
epic: epic-candidate-messages
date: 2026-12-15
verdict: accepted-with-open-items
criteria: declared
headless: false
---

# Retrospective — Epic 5: Candidate messages

## Epic summary

- **Epic:** [epic-candidate-messages.md](epic-candidate-messages.md). Requirements E05-REQ-01 to 40 live in the [epic PRD](prd-epic-candidate-messages/prd-epic-candidate-messages.md); the epic file restates the Story Coverage Matrix, three invariants (INV-5, 8, 9), two OKRs (OKR-1, OKR-2) and a `Done when` list. Criteria: **declared**.
- **Run mode:** interactive; the hiring manager asked for an evidence-only retro (no extra focus).
- **Tickets, in build order** (`tickets.py status`):

| Ref | Story | status / state | Plan | Delivered in |
| --- | --- | --- | --- | --- |
| 5.1 | [Send a message from the profile](tickets/story-send-a-message-from-the-profile.md) | done / done | [plan](tickets/story-send-a-message-from-the-profile-plan.md) | PR #37 foundation (`99b1ef2`), PR #38 screens (`b7267b8`) |
| 5.2 | [Edit the message templates](tickets/story-edit-the-message-templates.md) | built / review | [plan](tickets/story-edit-the-message-templates-plan.md) | PR #44 (`dee7dd6`) |
| 5.3 | [Nobody left hanging](tickets/story-nobody-left-hanging.md) | built / review | [plan](tickets/story-nobody-left-hanging-plan.md) | PR #49 (`59dcc76`) |
| 5.4 | [Close the loop](tickets/story-close-the-loop.md) | built / review | [plan](tickets/story-close-the-loop-plan.md) | PR #51 (`208e05e`) |

- **Still at `built`:** 5.2, 5.3, 5.4 (merged; awaiting Sofia's close). **Unfinished (`pending_tickets`):** none.
- **Ranges.** Every story merged by PR from its own branch, each after merging main, so each range is recovered from its merge on main as `<merge>^1..<merge>` (merges from main into the branch drop out):

| Story | Range | Commits | Merges (measured) | Files (code) | Lines added (code) |
| --- | --- | --- | --- | --- | --- |
| 5.1a | `99b1ef2^1..99b1ef2` | 2 | 1 (1) | 21 | 2,055 |
| 5.1b | `b7267b8^1..b7267b8` | 2 | 1 (1) | 4 | 556 |
| 5.2 | `dee7dd6^1..dee7dd6` | 7 | 2 (1) | 14 | 1,380 |
| 5.3 | `59dcc76^1..59dcc76` | 13 | 2 (1) | 21 | 1,176 |
| 5.4 | `208e05e^1..208e05e` | 10 | 2 (1) | 17 | 2,300 |

  "Code" leaves out `_bmad*`, the lockfile and migration snapshots (`git_evidence.py`). 5.1's WIP history stayed on `claude/epic-5-candidate-messages`; its PRs carry squashed foundation and screens commits.
- **`tickets.py trace`:** no uncovered, dangling or drifting ids. Not clean on three counts: (a) `declared_ids` is empty because the epic file points to the PRD's requirements instead of listing them, so trace cannot check REQ coverage (F-S1); (b) OKR-1 and OKR-2 are "unmapped" — no requirement carries them; 5.4 claims OKR-2, nobody claims OKR-1 (F-S2); (c) plans 5.2–5.4 omit the arch spine from `context` (F-S3).
- **Evidence inventory:**
  - **Read:** epic file, PRD, arch-epic, four story files, four plans (frozen intent, Design Notes, Implementation Notes, Review Triage Logs, Verification), `_bmad-output/deferred-work.md`, PR descriptions #37/#38/#44/#49/#51, the CI runs for each merge, `git log -- src/comms`.
  - **Code review:** one cross-story seam reviewer over the Epic 5 code on main `6aa89a5`, including Epic 4's and Epic 6's code that now calls it. The full multi-reviewer `bmad-review` over the epic diff was **not** re-run: each story already had a full 4-lens review (5.1, 5.3, 5.4) or a quick one (5.2), recorded in its plan. Scope **narrowed** to seams. I re-checked F1, F2, F5 and F6 against the code; the others are the reviewer's reading, marked as such.
  - **Re-run here:** typecheck, lint, `npm test`, `npm run e2e` (see Behavior verification).
  - **Run folders:** `prd-epic-candidate-messages/`, `arch-epic-candidate-messages/` (both read). No test or gate run folders.
  - **Session logs:** this coordinating session's own record (the builder session). Subagent transcripts were not read.
  - **Real applicant data:** none committed; tests use synthetic names and `example.org`; no test sends real email (capture transport or mocked Resend).
  - **Previous retrospective:** Epic 4 has none yet; the most recent is [Epic 2's](../epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md).

## Findings

Provenance: **Seam** = the cross-story reviewer (re-checked by this run where noted); **Retro** = this run's own reading; **Story review** = the in-story review logs.

### Spec-to-implementation reconciliation

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-S1 | The epic file says "E05-REQ-01 to 40, in the epic PRD" instead of listing them, so `trace` sees no declared ids and cannot prove coverage. Coverage holds by hand (each story's `covers` lists them; together 01–40). | `tickets.py trace` (`declared_ids: []`); epic file Requirements | **Fix now** (spec reconciliation, A5) | Refining headless, restate requirement ids in the epic file as Epic 2 did. |
| F-S2 | OKR-1 (Acknowledged) is declared by the epic but no Epic 5 requirement or story moves it; Epic 4's acknowledgment does, through 5.1's `queueSystemMessageTx`. OKR-2 is claimed by 5.4 but no requirement id carries it. | `trace` `unmapped_okrs`; PRD Instrumentation; `src/access/acknowledgment.ts` | **Fix now** (A5): map OKR-2 to E05-REQ-33, record OKR-1 as Epic 4's with Epic 5 providing the record. | OKR ids on the requirement that measures them. |
| F-S3 | Plans 5.2–5.4 omit the arch spine from `context`. | `trace` `missing_context` | **Accept** (each plan names the arch-epic, which cites the spine). | — |
| F-S4 | **Scope added mid-epic, recorded.** At BMad HQ's request 5.1 split into two PRs and gained Epic 4's system send (`queueSystemMessageTx`, `redacted`, AD-30, five message kinds). PRD D11 (one decision batch per outcome) was decided by the builder after 5.4's review and is **not yet confirmed** by the hiring manager. | 5.1 plan Implementation Notes; arch-epic "Contract offered to E04", AD-30; PRD D11 | **Accept** the system send (wins: Epic 4 built on it with no second message table). D11 → Open questions Q1. | — |

### Diff-scope review (seams)

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-R1 | **An applicant's own "Email me my link again" resets the no-contact clock.** Last contact counts any Sent message; Epic 4's `applicant_link` (public, rate-limited) is one. A candidate who asks again — the one most likely to feel ignored — drops off the 14-day flag. | `src/comms/contacts.ts:124-128` (re-checked: no kind filter); `src/access/applicant.ts` | **Fix now** (A1) — count `update`, `decision`, `step_sent` (and logged contacts); not `applicant_link`; write the rule into AD-28. | When a later epic adds a message kind, say which counts as contact. |
| F-R2 | **"Told" isn't tied to the current outcome.** The earliest Sent decision message or logged decision counts, whenever it was recorded. A candidate declined, sent "Not moving forward", reopened and later hired counts as told for the hire, so never gets "Welcome aboard" and the batch never lists them. | `src/comms/decisions.ts` `decisionStates` (re-checked: no `decided_at` filter); `src/hiring/moves.ts` reopen | **Fix now** (A1) — count only told evidence recorded on or after `decided_at`, keeping 5.4's back-dated-contact rule; use the same rule on the card. | Cross-story rule in the arch-epic: "told" is per decision. |
| F-R3 | A Failed or stuck decision message can still be retried from the profile after the batch told the candidate, or after the outcome changed. | `src/comms/messages.ts` `prepareRetryTx`, `listMessagesTx` (Seam) | **Fix now** (A1, with F-R2). | — |
| F-R4 | The batch can send a new decision to a candidate whose earlier decision is unconfirmed (only unticked by default), bypassing story 6.10's "confirm it wasn't received" gate on the profile. | `src/comms/decisions.ts` `checkDecisionTx`; `decision-batch.tsx` (Seam) | **Fix now** (A1): unconfirmed rows can't be ticked; point to the profile. | When a later story adds a gate to one send path, check every send path. |
| F-R5 | Retiring or renaming "Welcome aboard" makes the Hired batch and prompt fall back to the first decision template by name — "Not moving forward". | `src/comms/model.ts` `defaultDecisionTemplate` (re-checked) | **Fix now** (A1): fall back to no template and an empty draft. | Store default template ids, not names (later). |
| F-R6 | **Imported decided candidates count as waiting.** Epic 2's import creates Declined/Hired applications with old decision dates; 5.4 counts them, so an imported role reads "0 of 15 told" and the batch lists all 15. | `src/hiring/import.ts`; `src/comms/decisions.ts` (re-checked: no `origin` filter) | **Fix now** (A1): leave out imported applications decided before their import. | — |
| F-R7 | Epic 4's step emails (a staff action) are recorded as system sends: no `sent_by`, Reply-To `EMAIL_REPLY_TO`, history actor null; the audit details don't name the job. | `src/comms/messages.ts` system path; `src/access/steps.ts` (Seam) | **Defer** (A3, Epic 4 owner). | — |
| F-R8 | `message` and `logged_contact` FKs are ON DELETE NO ACTION, and `logged_contact.logged_by` is NOT NULL: the Epic 6 purge must delete them first. | `0012_messages.sql`, `0016_logged_contact.sql` | **Defer** to Epic 6 (already relayed by BMad HQ; A4). | — |
| F-R9 | Logged contacts can't be corrected (wrong date or decision tick stays). | 5.3 Review Triage #17; deferred-work | **Defer** — hiring manager decision (Q2). | — |

**Seams checked and clean** (Seam): redacted Epic 4 messages never retried or counted as told; story 6.10's 23-hour retry rule used the same way by card, retry and batch; the batch reuses 5.1's record → send → settle with the message id as idempotency key, and replays report `repeated`; a template retired or edited mid-batch never changes or sends what wasn't checked; every entry point goes through `permissionFirst`/`withAccess`; audit details hold ids, enums and counts only; batch sends and logged decisions lock the application row; the readout's `waiting` equals what the batch lists; one church time zone everywhere.

### Aggregate views

| View | Result | Source / scope |
| --- | --- | --- |
| Architecture delta | New module `src/comms` (AD-24) under Access; lint forbids Comms → Access and pages → `src/comms/schema`. Hiring keeps two small label copies (`MESSAGE_KIND_LABELS`, `CONTACT_WAY_LABELS`) because Hiring may not import Comms; the second has a key-equality test, the first does not. **Accept.** | `eslint.config.mjs`; `src/hiring/moves.ts`; 5.3 review #9. **Narrowed:** no dependency-graph tool. |
| Duplication map | No duplicated send logic: 5.4's batch and Epic 4's system send both reuse 5.1's create/deliver/settle. Fill-ins and template rules share one module (`fill-ins.ts`, `template-schema.ts`). | Seam review; plans |
| Size growth | Largest Epic 5 files: `src/access/messages.ts` 725, `messages-card.tsx` 711, `src/comms/messages.ts` 607. The card holds the list, Send dialog, Log contact dialog and decision prompt in one client file. **Defer:** split the card's dialogs into their own files when it next changes. | `wc -l` on main `6aa89a5` |
| Pattern divergence | None that matters: `withAccess`, `ActionResult`, Zod schemas shared by form and server, `noun.verb` events. One deliberate exception (AD-25): settles are recorded with `recordAuditEvent` outside `withAccess`. | Diff; arch-epic AD-25 |

### Process

| # | Finding | Source | Disposition | Prevention |
| --- | --- | --- | --- | --- |
| F-P1 | **Migration renumbering every time.** Both migrations were renumbered after merging main (0011 → 0012, 0015 → 0016) because Epics 3, 4 and 6 claimed numbers in parallel; `drizzle-kit generate` overwrote another epic's snapshot twice and had to be restored. The README note now covers it generally. | 5.1 and 5.3 plan Implementation Notes; commits `b63817f`, `ffc5916` | **Accept** (handled each time, no drift). | A11: generate, rename, restore — or reserve numbers per epic at refinement. |
| F-P2 | **Reviews earned their cost.** Full reviews found real highs in every email-sending story: Resend outages stored as "refused" and an untested adapter (5.1); a hire sent the rejection text and an unusable 100 cap (5.4). | Plans' Review Triage Logs | — (win) | Keep full review for anything that emails candidates. |
| F-P3 | **The 5.2 teardown fix missed its PR**: pushed after #44 merged, then found on main already. The first 5.2 report also gave the wrong PR number (#39 for #44). | BMad HQ messages; commit `984055d` | **Accept.** | Copy PR numbers from `gh` output; push fixes before reporting. |
| F-P4 | **WIP commits by the coordinator** while an implementer worked (forced by the stop hook) left noisy history on story branches; the PRs merged with it. | Branch logs (e.g. `6d6189c`, `bbd4433`) | **Accept.** | — |
| F-P5 | **Local checks need a non-default role setting.** `migrations.test.ts` needs `createrole_self_grant`, and lock-wait tests that poll `pg_stat_activity` fail for the non-superuser `hd` (5.2 switched to `pg_locks`; Epic 6's 6.1 test still polls `pg_stat_activity`). | 5.1/5.2 Implementation Notes; this run's `npm test` | **Fix now** (A6). | — |
| F-P6 | **The 5.4 merge's CI run was cancelled** (`49525508945`); a later main run deployed the same code. | GitHub Actions runs | **Accept.** | — |
| F-P8 | **The e2e suite on main is red in 2 specs after later merges**, one of them Epic 5's `messages.spec.ts` as edited by story 6.10, the other a shared-data collision. CI does not run Playwright (README "In CI"), so nobody saw it. | This run's e2e; `git log -- tests/e2e/messages.spec.ts` | **Fix now** (A9). | Run `npm run e2e` before merging any PR that edits another epic's spec; give each spec unique role titles. |
| F-P7 | A usage limit stopped the 5.4 build mid-way; its partial work was saved as WIP and the same agent resumed. | `b78c172`; this session | **Accept.** | — |

## Behavior verification

Re-run on `claude/epic-5-retro` (= main `6aa89a5`, which includes Epics 3, 4 and 6 work since), against local Postgres 16:
- `npm run typecheck`, `npm run lint`: clean.
- `npm test`: 51 files; **739 passed, 7 failed**. All 7 failures are in Epic 6's `tests/integration/users-concurrent-demotion.test.ts` ("the change never waited on the lock"): it polls `pg_stat_activity`, which the local non-superuser `hd` role cannot see for other roles. CI's runs on the same code passed. Not Epic 5 code (F-P5).
- `npm run e2e -- --trace off`: 26 tests, **24 passed, 2 failed** (both re-run once, same result):
  - `tests/e2e/messages.spec.ts:155` expects "Not confirmed: this message may have reached the candidate."; the card showed "Not confirmed — it may not have been sent." Story 6.10 (`4a3cebc`, `94da98e`) changed this Epic 5 spec; the card shows the first text only when the row is `resendable` (23-hour rule from creation), so the spec's fixture and the rule disagree on this run (F-P8).
  - `tests/e2e/typography.spec.ts:194`: two roles named "Children's Ministry Director" in the shared e2e database (strict-mode violation) — a data collision between specs, not Epic 5 code (F-P8).
  At Epic 5's last merge (#51, `208e05e`) the full suite passed 22/22 (5.4 plan Verification).
- Per-story merges: CI runs `49450309886` (5.1a), `49451094489` (5.1b), `49454806395` (5.2), `49459413440` (5.3) succeeded, including the migrate job applying `0012_messages` and `0016_logged_contact`; 5.4's run was cancelled (F-P6).

The deployed preview was **not exercised by this run**, and no message has gone through real Resend in any test. The hiring manager's Safari checks for #38, #44, #49 and #51 are listed in their PRs; none is recorded in a plan yet.

## Previous-retro follow-through

From [Epic 2's retrospective](../epic-candidate-profiles-and-notes/epic-candidate-profiles-and-notes-retrospective.md) Action items (Epic 4 has no retrospective):

| Item (owner) | Landed? | Evidence |
| --- | --- | --- |
| A1 CI migrations story (Dev, HM) | **Done** | CI `migrate` job applied 0012 and 0016 on merge (runs above). |
| A2 Launch check story (PO, HM, Dev) | **Done in part** | Launch-check record merged (#31, #34–#36); Epic 5 relied on its email-domain outcome (`mail.ccconbell.com`, arch spine). |
| A3 Import and text-search hardening (Dev) | **Done** | Story 6.4 done (`tickets.py status`). |
| A4 Stage-number colour (UX, Dev) | **No evidence found** in Epic 5 (not an Epic 5 surface). | — |
| A5 Confirm deploy finished before a preview re-test; Safari check for viewer changes (HM, BMad HQ) | **In practice** | Each Epic 5 PR lists Safari checks; no recorded checks yet. |
| A6 Name migration order in parallel plans (PO) | **Partly** | Epic 5's own order was named (epic Notes: 5.1 then 5.3), but cross-epic numbers still collided (F-P1). |
| A7 Spec reconciliation for 2.6 (PO) | **Done** before this epic. | Epic 2 retro Closure. |

## Action items

All **proposed**; the hiring manager decides.

| # | Action | Owner | When | Source |
| --- | --- | --- | --- | --- |
| A1 | **Ticketed as story 5.5, Message-rule hardening (HM, 2026-12-15), with the contact correction (Q2).** last contact ignores `applicant_link` (F-R1); "told" counts only evidence on or after the current decision, on the readout, batch and card (F-R2); retry refuses a decision message once told or outcome changed (F-R3); unconfirmed decision rows can't be ticked in the batch (F-R4); default-template fallback starts empty (F-R5); imported decided candidates are left out of the readout and batch (F-R6). Full review (sends email). | PO tickets; Dev builds | Before the first real role closes | F-R1–F-R6 |
| A2 | **Done:** confirmed 2026-12-15. Was: hiring manager confirms PRD D11 (one decision batch per outcome). | HM | Before #51's flow is used | F-S4, Q1 |
| A3 | Epic 4: record step emails with the staff sender (`sent_by`, Reply-To, history actor) and name the system job in audit details. | Epic 4 owner | Next Epic 4 change | F-R7 |
| A4 | **With Epic 6** (BMad HQ). Epic 6 purge: delete `message` and `logged_contact` before `application`; decide `logged_by` on user removal. | Epic 6 owner | With the purge story | F-R8 |
| A5 | Spec reconciliation: list E05-REQ-01..40 in the epic file; map OKR-2 to E05-REQ-33 and record OKR-1 as Epic 4's. | PO | At epic close | F-S1, F-S2 |
| A6 | **Deferred (HM, 2026-12-15):** sandbox-only; passes in CI. In `_bmad-output/deferred-work.md`. Was: make local checks pass without hand-set role options: document `createrole_self_grant` in the README's Local development, and switch Epic 6's 6.1 lock-wait test to `pg_locks`. | Dev | Next test-touching PR | F-P5 |
| A7 | Record the hiring manager's preview checks for 5.1–5.4 in each plan (Epic 1 A13 practice). | HM, BMad HQ | After the checks | Behavior verification |
| A9 | **Dropped (HM, 2026-12-15):** already fixed on main by #67. Was: fix the two failing e2e specs on main: `messages.spec.ts:155` (6.10's unconfirmed-row expectation vs the 23-hour rule) and `typography.spec.ts:194` (unique role titles per spec); consider a Playwright job in CI. | Dev (Epic 6 owner for 6.10's change) | Next PR | F-P8 |
| A8 | Split `messages-card.tsx` dialogs into their own files when the card next changes. | Dev | With A1 | Size growth |

## Decision records

Candidates from the plans: record-first/send/settle with the message id as idempotency key (5.1, AD-25); personal links redacted from stored messages (AD-30); last contact computed on read (AD-28); one decision batch per outcome (5.4, PRD D11). Each is already recorded in the [arch-epic](arch-epic-candidate-messages/arch-epic-candidate-messages.md) or the PRD, so none passes the "not already recorded" test. **No ADR proposed or written.**

## Acceptance verdict

**accepted-with-open-items** (criteria **declared**).

| Done when | Met? | Evidence |
| --- | --- | --- |
| Every candidate in a closed hire got a decision message (readout n of n told) | **Built, not yet observed live**: the readout and batch exist and are tested; no real role has closed with them. F-R2 and F-R6 can make the count wrong in two cases until A1. | 5.4 tests; `decisions.spec.ts` |
| A message reaches the hiring manager's inbox from a test profile and shows Sent | **Not recorded** — awaits the preview check (A7). | PR #38 Safari checks |
| Interviewers refused every send, template edit and contact log, each recorded | **Yes** | `messages.test.ts`, `templates.test.ts`, `contacts.test.ts`, `decisions.test.ts` |

Requirements: E05-REQ-01..40 covered by the four stories (by hand; F-S1). Invariants: INV-5 met with F-R1's gap; INV-8 met (recipient always the application's own person, read at send); INV-9 met (every path audited, no content in details). OKR-2: measured by the readout (E05-REQ-33); OKR-1: Epic 4's, recorded through Comms.

No ticket is unfinished. The open items (A1–A8) don't block using messages on test data; A1 should land before the first real role closes.

## Open questions

Asked of the hiring manager through BMad HQ, all answered on 2026-12-15:
- **Q1 (one batch per outcome):** keep it. PRD D11 is confirmed: Declined starts from "Not moving forward", Hired from "Welcome aboard".
- **Q2 (correcting a logged contact):** the person who logged it, or an admin, can correct the date or the decision tick. A reason is required, and History keeps the old and new values. Admins are included so a mistake can be fixed after that person leaves (PRD D12, E05-REQ-47..49).
- **Q3 (where A1 goes):** Epic 5 story 5.5, built now, with Q2's correction; full review; the hiring manager merges the PR; Safari checks included.

The verdict, accepted-with-open-items, is accepted by the hiring manager (2026-12-15).

## Closure

On 2026-12-15, after the hiring manager accepted this retrospective, Sofia (`bmad-agent-po`):
- marked stories 5.2, 5.3 and 5.4 done (5.1 was already done);
- added story 5.5, Message-rule hardening ([ticket](tickets/story-message-rule-hardening.md)), covering E05-REQ-41..49 from A1 and Q2;
- reconciled the epic file (A5): requirement ids listed, OKR-2 mapped to E05-REQ-33, OKR-1 recorded as Epic 4's; 5.5 in the Story Coverage Matrix;
- recorded D11 as confirmed and D12 in the PRD;
- moved A6 to `_bmad-output/deferred-work.md` and dropped A9 (fixed on main by #67).

The epic stays open until 5.5 is done.

## Addendum, 2026-12-16: story 5.5 (headless, for BMad HQ)

- **Built:** story 5.5, Message-rule hardening, merged in PR #91 (`3d64e7b`). Migration `0028_message_rule_hardening` was renumbered from 0027 after main took `0027_archive` (`cf832ae`). `drizzle-kit generate` overwrote an old snapshot twice, and it was restored by hand each time (5.5 plan Implementation Notes).
- **Went well:** A1 and Q2 landed as planned. A full 4-lens review found 22 items; 12 were fixed before merge, including 2 medium (a correction allowed on an archived person; the Correct dialog's date limit). The one deferred item (Log contact on an archived person) was decided by BMad HQ and done in the same PR (`56bf291`).
- **Went wrong:** the migration renumber and snapshot overwrites (Epic 6 A8, the snapshot-chain guard, is still not done). The PR merged with no Safari check recorded.
- **Status:** 5.5 stays **built**; its Safari check is still owed (see [docs/checklists/safari-iphone-checks.md](../../../../docs/checklists/safari-iphone-checks.md)). The epic closes when it is recorded.
- **Action:** the snapshot-chain guard goes to the cleanup batch session (see the [Epic 7 retrospective](../epic-ux-overhaul/epic-ux-overhaul-retrospective.md), A2). The verdict above is unchanged.
