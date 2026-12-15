---
id: 14
type: story
title: "Forward moves without a typed reason"
parent: epic-ux-overhaul
covers: [E07-REQ-56, E07-REQ-57, E07-REQ-58]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [13]
refined: true
hitl: false
risk: medium
---

# Forward moves without a typed reason

## Description

Moving a candidate forward no longer needs a typed reason; declines, withdrawals, hires, reopenings and backward moves still do.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Move dialog on the candidate profile.
**Source:** UX overhaul review — Finding 9; slice 14; D3.

## Requirements

- **E07-REQ-56 — Optional forward reason:** WHEN the target stage comes later in the application's own setup version, the hiring dashboard shall accept a move with no reason.
- **E07-REQ-57 — Reason kept elsewhere:** The hiring dashboard shall still require a reason for a backward move, Decline, Withdrew, Record hire and Reopen.
- **E07-REQ-58 — Stored empty:** WHEN a forward move has no reason, the hiring dashboard shall store the history reason as null and show "moved to <stage>" with no quote.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `src/hiring/moves.ts (moveStageSchema, moveStageTx)`
- `src/access/moves.ts`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx`
- `tests/integration/moves.test.ts (or the existing moves tests)`
- `tests/e2e/profile.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-56 | Applied → Interview, blank reason | Saved; history "moved to Interview" | Integration + e2e |
| E07-REQ-57 | Interview → Applied, blank reason | Refused "Enter a reason." | Integration |
| E07-REQ-58 | Forward move, blank | `application_history.reason` is null; audit event unchanged | Integration |

Verify: On iPhone Safari, move a candidate forward without typing anything: one tap on Move ▾, one on the stage, one on Move. Try to move a candidate back a stage without a reason; the dialog asks for one.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, move a candidate forward without typing anything: one tap on Move ▾, one on the stage, one on Move. Try to move a candidate back a stage without a reason; the dialog asks for one.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 9; slice 14; D3)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- No migration: `application_history.reason` is already nullable (checked 2026-12-15).
