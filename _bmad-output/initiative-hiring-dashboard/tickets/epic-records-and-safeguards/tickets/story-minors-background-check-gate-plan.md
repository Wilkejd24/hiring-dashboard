---
title: 'Minors background-check gate'
type: feature
ticket: '5'
created: '2026-12-15'
status: done
baseline_revision: '0ded03ddfd3df08ae8a26675182dccb955898d40'
route: full
route_source: pinned
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
followup_review_recommended: false
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
warnings: []
deferred: []
---

<intent-contract>

## Intent

**Traces:** E06-REQ-24, E06-REQ-25, E06-REQ-26, E06-REQ-27; INV-1, INV-9

**Problem:** Roles carry a Works-with-minors flag, but nothing records a candidate's background check, and anyone can be marked Hired regardless.

**Approach:** One checklist row per application and item (today: the background check) holding only state, when and who; a checklist card on the profile; `setOutcomeTx` refuses Hired while any item is not complete. All through `src/access/` with one audit event per change.

## Boundaries & Constraints

**Always:** INV-1 (every read/change through `withAccess`), INV-9 (one event per change; details `{applicationId, item, state}` only; refusals recorded). Items and states come from one code constant. The gate runs inside the hire transaction after the role/application locks.

**Never:** report contents, files or free text on an item; a ministerial duties record (dropped 2026-12-15); gating imports; retention, purge or export work (stories 6.6–6.9); changing `recordHire`'s signature.

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| E06-REQ-26 | Hire, minors role, check not Cleared | Not started / Submitted / Not cleared | `safeguards_incomplete`, message "… Still open: Background check."; application stays open | HiringInputError, rollback |
| E06-REQ-26 | Hire after Cleared | Cleared | Hired | none |
| E06-REQ-26 | Flag off / role never flagged | flag false | Hired allowed; rows kept; no checklist on profile | none |
| E06-REQ-25 | HM sets the status | valid item/state | row upserted with set_by/set_at; event `safeguard_check.updated`; history `safeguard_check_updated` | same state → nothing recorded |
| E06-REQ-25 | Interviewer sets the status | any | `forbidden`; refused event | AccessRefusedError |
| E06-REQ-27 | Bad item/state | `state: "done"`, free text | `invalid_input`; DB check refuses | zod + `^[a-z_]{1,40}$` check |
| E06-REQ-26 | Import a Hired row into a minors role | CSV outcome Hired | imported as Hired | none |

</intent-contract>

## Code Map

- `src/hiring/safeguard-checklist.ts` -- the one constant `SAFEGUARD_CHECKLIST`, labels, `openSafeguardItems`, refusal message.
- `src/hiring/safeguards.ts` -- `getChecklistTx`, `setSafeguardCheckTx` (locks role share, then application update, as `lockApplication` does), `assertHireSafeguardsTx`.
- `src/hiring/schema.ts` `safeguardCheck`; `src/hiring/model.ts` history kind `safeguard_check_updated`.
- `src/hiring/moves.ts` `setOutcomeTx` -- the only non-import code that sets Hired (grep: close-out sets Declined; `addCandidateTx` import path not gated); `listHistoryTx` labels.
- `src/access/safeguards.ts` `setSafeguardCheck`; `src/access/candidates.ts` `getApplication` adds `checklist`.
- `app/(staff)/roles/actions.ts` `setSafeguardCheckAction`; profile `safeguard-checklist-card.tsx`, `page.tsx`, `history-card.tsx`.
- `db/migrations/0022_role_safeguards.sql` (+ journal idx 21, `0022_snapshot.json`); explicit GRANT to `hiring_app`.
- `tests/integration/helpers.ts` `resetDatabase` truncates `safeguard_check`.

## Tasks & Acceptance

**Execution:**
- [x] constant, schema, migration, hiring ops, gate, access, server action, profile card, history text.
- [x] `tests/integration/safeguards.test.ts`, `tests/e2e/safeguards.spec.ts`.
- [x] docs: epic file, tickets.toml entry 5, PRD CAP-9/E06.

**Acceptance Criteria:**
- E06-REQ-24: WHERE a role works with minors, the profile shall show the checklist card, editable with `candidate.manage`, read-only otherwise.
- INV-9: WHEN a status change commits, exactly one audit event shall be written whose details pass `nonIdDetails`.

## Implementation Notes

- Preview check (hiring manager, Safari, 2026-12-15): all background-check gate checks passed on main 6aa89a5; migration 0022_role_safeguards applied by CI run 49536917143.

- No subagent tool was available in this session, so implementation and the quick review ran inline in the builder's own context.
- The branch was rebased onto `origin/main` before code changes: `claude/epic-6-records` lacked `0019_candidate_steps`, so its newest snapshot did not match the schema and `drizzle-kit generate` wanted to drop Epic 4 tables. On main, generate is clean.
- `drizzle-kit generate` overwrites the newest snapshot when numbering skips; the generated snapshot was moved to `0022_snapshot.json`, the overwritten one restored, the journal entry set to idx 21 / tag `0022_role_safeguards` / current epoch ms.
- Item and state are `text` with a pattern check, not enums, so a new item needs no migration.
- Gate refusals are `HiringInputError` like other hiring rules (no audit event, message shown in the Move dialog).
- Local e2e: the installed Chromium (1243) is older than Playwright 1.66 expects; the spec ran through a throwaway config pointing `executablePath` at `/opt/pw-browsers/chromium_headless_shell` (not committed).

## Plan Change Log

- 2026-12-15, scope change from the hiring manager via the coordinator: checklist narrowed to the background check only; the ministerial duties record (column, card, event, gate) removed. Intent contract rewritten; story file renamed to `story-minors-background-check-gate.md`. KEEP: the one-constant checklist, the gate inside `setOutcomeTx`, imports ungated.

## Review Triage Log

### 2026-12-15 — Review pass
- verdicts: 4 findings — high 0, medium 0, low 2, false 2, maybe-false 0 (quick lens run inline by the builder: no subagent tool in this session)
- findings:
  - `[low]` `[patch]` Checklist select is controlled by the server value, so a chosen state snaps back until the save returns — patched with `useOptimistic` in `safeguard-checklist-card.tsx`.
  - `[low]` `[patch]` README did not document the checklist, its constant or `safeguard_check.updated` — added a README bullet and the event to the audit list.
  - `[false]` `[reject]` A checklist change and a hire could interleave and hire on a stale Cleared — both lock the role FOR SHARE then the application FOR UPDATE (`lockApplication`, `setSafeguardCheckTx`), so they serialize; the gate reads after the locks.
  - `[false]` `[reject]` `ALTER TYPE ... ADD VALUE` inside the migrator's transaction fails — Postgres 12+ allows it when the value is not used in the same transaction; nothing in 0022 or later uses it, and the migrator ran it in the integration and e2e setups.

## Design Notes

- A missing row is the item's first state (Not started); rows are upserted on change only.
- Changes are refused when the role isn't works-with-minors (`not_works_with_minors`); turning the flag off keeps rows and lifts the gate.

## Verification

**Commands:**
- `TEST_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_test_65 npx vitest run` -- expected: all pass
- `npx tsc --noEmit && npm run lint` -- expected: clean
- `npx drizzle-kit generate` -- expected: no changes
- `E2E_DATABASE_URL=postgres://hd:hd@localhost:5432/hd_e2e_65 flock /tmp/claude-0/s/500960537558/scratchpad/e2e.lock npx playwright test tests/e2e/safeguards.spec.ts --trace off` -- expected: pass

## Auto Run Result

Status: built

- Works-with-minors checklist (background check only) on the profile, stored in `safeguard_check` (migration `0022_role_safeguards`), changed through `setSafeguardCheck` (`candidate.manage`, event `safeguard_check.updated`, history entry); `setOutcomeTx` refuses Hired until every item is complete; imports ungated.
- Verification: `npx vitest run` 48 files / 691 tests passed; `tsc` and `lint` clean; `drizzle-kit generate` reports no changes; e2e `safeguards.spec.ts`, `profile.spec.ts`, `roles.spec.ts` passed (local Chromium path override, see Implementation Notes).
- Residual risk: no subagents were available, so implementation and review ran in one context.

### Independent quick review (orchestrator, 2026-12-15)

- [important] [patched] `setSafeguardCheckTx` accepted changes after an outcome (Hired then "Not cleared"). Now refused with `application_ended`; the card is read-only on ended applications. Test added.
- [nit] [patched] Tests added: a hire and a checklist change at the same moment (5 rounds) never both succeed; an interviewer's Hired is refused by permission and recorded.
- [nit] [patched] The card shows "Saving…" while a change saves.
- [nit] [rejected] DB check lists keys by pattern, not values: deliberate, so adding a checklist item needs no migration; the zod schema at the access layer is the only write path.
- [nit] [deferred] The Complete badge updates on revalidation, not optimistically; low impact.
