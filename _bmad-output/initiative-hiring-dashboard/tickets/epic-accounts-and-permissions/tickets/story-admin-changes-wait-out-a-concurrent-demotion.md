---
id: 4
type: story
title: "Admin changes wait out a concurrent demotion"
parent: epic-accounts-and-permissions
covers: [E01-REQ-09, E01-REQ-11]
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/tickets/story-accounts-hardening-after-the-epic-1-retrospective-plan.md]
after: [3]
refined: true
hitl: false
risk: medium
---

# Admin changes wait out a concurrent demotion

## Description

Close the narrow race the story 1.3 full review found (finding F2): an admin's user change that waits on the admins' lock while another admin demotes or deactivates them still commits, and is logged as allowed. Needed before a second admin is added.

## Requirements

- **E01-REQ-11 — Demoted while waiting:** IF an admin is demoted or deactivated while their user change waits on a lock, THEN the data access layer shall refuse that change.
- **E01-REQ-11 — Refusal recorded:** WHEN the data access layer refuses such a change, it shall record one refused audit event and keep no part of the change.
- **E01-REQ-09 — Self-changes still work:** WHEN an admin demotes or deactivates themself and another active admin remains, the hiring dashboard shall apply the change.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: the `withAccess` and `assertAccess` call signatures; the last-admin rule (E01-REQ-10); audit event names.
- Must not change: no lock that two admins can take in opposite orders (no deadlock between two admins changing each other).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Demoted while waiting | Admin B's uncommitted demotion of A holds A's row; A's change to user C starts, then B commits | A's change refused; C unchanged; one refused event; no allowed event | Integration test with two connections, waiting until A's change is blocked on the lock |
| Deactivated while waiting | Same, with deactivation | Same | Integration test |
| Self-changes still work | Admin demotes or deactivates self with another admin present | Applied; existing E01-REQ-10 tests pass | Existing integration tests |
| No deadlock | Two admins change each other at the same moment | Both finish (one may be refused by the last-admin rule); no deadlock error | Integration test |

Verify: `npm test` passes, including the two-connection tests above.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/epic-accounts-and-permissions.md, section Requirements
- review — _bmad-output/initiative-hiring-dashboard/tickets/epic-accounts-and-permissions/tickets/story-accounts-hardening-after-the-epic-1-retrospective-plan.md, Review Triage Log, "Full code review after merge", F2

## Notes

- Decision: 2026-12-14 the hiring manager (via BMad HQ) deferred story 1.3 review finding F2 to this story. Trigger: build it before a second admin is added.
- Design note (lock order, for the builder to confirm in its plan): `withAccess` re-reads the actor's row once, without a lock, before `run`. A post-`run` re-read was tried and reverted, because it refused legitimate self-demotion. Candidate: the user-mutating operations in `src/identity/users.ts` take the actor's id and, after `lockActiveAdmins` (which takes `FOR UPDATE` on active admins in id order, waits for an in-flight demotion and re-checks its WHERE clause), refuse when the actor is not among the locked active admins. The check runs before the operation's own update, so self-changes pass. It takes no new lock, so the existing lock order holds. The refusal must surface as the gate's `AccessRefusedError` with its refused event, not as a validation error.
