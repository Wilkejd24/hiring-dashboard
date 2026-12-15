---
id: 2
type: story
title: "Ended roles open on every candidate"
parent: epic-ux-overhaul
covers: [E07-REQ-74, E07-REQ-75]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [4]
refined: true
hitl: false
risk: low
---

# Ended roles open on every candidate

## Description

A Filled or Closed role opens on all its candidates, grouped by outcome, instead of an empty Active list, and hides tools that no longer apply.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Role page of a Filled or Closed role.
**Source:** UX overhaul review — Finding 8; slice 2.

## Requirements

- **E07-REQ-74 — Default All:** WHEN a user opens a Filled or Closed role, the list shall default to All, grouped Hired, Declined, Withdrew.
- **E07-REQ-75 — Hide tools:** WHILE a role is Filled or Closed, the role page shall hide Add candidate, Import candidates and Share with committee.

## Invariants & Boundaries

- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/page.tsx`
- `app/(staff)/roles/[roleId]/candidate-list.tsx`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-74 | Open the Filled Office Administrator role | 4 candidates, Hired first | e2e |
| E07-REQ-75 | Same role | No Add, Import or Share | e2e |

Verify: On iPhone Safari, open a Filled role: the hired person is at the top, the declined ones follow, and there is no empty "No candidates match this filter" message.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open a Filled role: the hired person is at the top, the declined ones follow, and there is no empty "No candidates match this filter" message.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 8; slice 2)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- None.
