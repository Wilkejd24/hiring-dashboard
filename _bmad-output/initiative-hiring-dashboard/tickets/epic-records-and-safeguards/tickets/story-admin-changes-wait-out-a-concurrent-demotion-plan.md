---
title: 'Admin changes wait out a concurrent demotion'
type: bugfix
ticket: '1'
created: '2026-12-15'
status: done
baseline_revision: '5368bbd70aee8eecb19a745c37de150f37468554'
route: oneshot
route_source: auto
risk: medium
review: thorough
review_source: pinned
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/tickets/story-accounts-hardening-after-the-epic-1-retrospective-plan.md]
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** E01-REQ-09, E01-REQ-11, INV-1, INV-9; story 1.3 review F2

**Problem:** `withAccess` re-reads the actor's row once, without a lock, before `run`. An admin's user change that then waits on the admins' lock while another admin demotes or deactivates them commits, logged as allowed.

**Approach:** The user-mutating operations take the actor's id and, right after `lockActiveAdmins` (FOR UPDATE on active admins in id order, which waits out the in-flight demotion and re-checks its WHERE clause), refuse with `NotPermittedError("actor_not_admin")` when the actor is not among the locked admins. The check runs before the operation's own update, so self-changes pass. No new lock. `createUserTx` takes the same lock and check.

## Boundaries & Constraints

**Always:** the refusal surfaces as the gate's AccessRefusedError with one refused event (details `{permission, rule}`), nothing kept.

**Never:** change `withAccess`/`assertAccess` signatures, the last-admin rule, or audit event names; add a lock two admins can take in opposite orders.

## I/O & Edge-Case Matrix

| ID | Scenario | Expected |
|----|----------|----------|
| E01-REQ-11 | B's uncommitted demotion of A holds A's row; A's update/deactivate/create starts, blocks, B commits | forbidden; C unchanged; one refused event `actor_not_admin`; no allowed event |
| E01-REQ-11 | Same with deactivation | same |
| E01-REQ-09 | Admin demotes or deactivates self, another admin remains | applied |
| no deadlock | A demotes B while B deactivates A, a third admin present (5 rounds) | one ok, one forbidden, never a deadlock error |

</frozen-after-approval>

## Code Map

- `src/identity/users.ts` -- `assertActorStillAdmin`, called after `lockActiveAdmins` in `createUserTx`, `updateUserTx`, `setUserActiveTx` (new first param `actorUserId`).
- `src/access/users.ts` -- passes `allowed.userId` from `withAccess`.
- `src/access/index.ts` -- doc comment on `withAccess` updated.
- `tests/integration/users-concurrent-demotion.test.ts` -- two-connection tests: waits on `pg_stat_activity.wait_event_type = 'Lock'` before the blocker commits.

## Verification

- `npx vitest run` -- 46 files, 664 tests pass. The new file's 7 race tests fail with the fix reverted.

## Review Triage Log

- Full review (one independent reviewer, thorough): no important findings. Re-checked the Postgres EvalPlanQual reasoning, deadlock risk of `createUserTx` now locking admins, and test soundness (34/34 three times).
- Nit 1 (fixed): `lockActiveAdmins` now takes `FOR NO KEY UPDATE`, which still serializes admin changes but no longer waits on key-share locks from rows that reference a user (audit events, documents).
- Nit 2 (fixed): `withAccess`'s comment keeps the caveat that other changes waiting on other row locks are not covered.
- After fixes: `npx tsc --noEmit`, lint, `npx vitest run` -- 46 files, 664 tests pass.

## Implementation Notes

- Accepted 2026-12-15 without a preview check (no UI): merged as 0ded03d, deployed by CI run 49533769059 (test, migrate, deploy all passed).
