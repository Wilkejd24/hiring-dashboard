---
id: 12
type: story
title: "Record a vote and finish the step"
parent: epic-ux-overhaul
covers: [E07-REQ-44, E07-REQ-45, E07-REQ-46, E07-REQ-47, E07-REQ-48, E07-REQ-49]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [9]
refined: true
hitl: false
risk: high
---

# Record a vote and finish the step

## Description

Recording a committee or consistory vote offers the next step in the same dialog, so a vote, the move and the hire take one dialog instead of four.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Record vote dialog on the candidate profile.
**Source:** UX overhaul review — Finding 6; §5.4, wireframe 4; slice 12; D4.

## Requirements

- **E07-REQ-44 — Committee follow-up:** WHEN a user records a Recommended committee vote and the role has the offered stage, the dialog shall show "Also move to <stage>", ticked by default.
- **E07-REQ-45 — Consistory follow-up:** WHEN a user records an Approved consistory vote, the dialog shall show "Also record the hire", ticked by default, with an editable prefilled reason.
- **E07-REQ-46 — Hire blocked:** IF the background check blocks the hire, THEN the dialog shall untick and disable "Also record the hire" and say why.
- **E07-REQ-47 — Two recorded actions:** WHEN the box is ticked, the hiring dashboard shall record the vote, then the move or hire, as two separate access-checked actions.
- **E07-REQ-48 — Follow-up failure:** IF the vote saves and the follow-up fails, THEN the dialog shall say the vote was recorded and show the follow-up's error with Try again.
- **E07-REQ-49 — Corrections untouched:** WHEN a user corrects a vote, the dialog shall offer no follow-up.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/committee-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx (OfferedMoveButton reuse only)`
- `tests/e2e/committee.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-44 | Record Recommended at Committee vote, box ticked | Vote recorded and stage is Consistory vote; two history rows | e2e |
| E07-REQ-45 | Record Approved, box ticked, check Cleared | Vote recorded and Hired | e2e |
| E07-REQ-46 | Works-with-minors, check Submitted | Box disabled with the reason; vote alone recorded | e2e |
| E07-REQ-47 | Any ticked save | `vote.recorded` then `application.stage_changed` or `application.hired` | Integration |

Verify: On iPhone Safari, record a Recommended committee vote with the box ticked: the dialog fits the screen, the date picker is Safari's own, and after saving the stage shows Consistory vote. Record an Approved consistory vote on a works-with-minors role whose check is not Cleared; the hire box is disabled with the reason.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, record a Recommended committee vote with the box ticked: the dialog fits the screen, the date picker is Safari's own, and after saving the stage shows Consistory vote. Record an Approved consistory vote on a works-with-minors role whose check is not Cleared; the hire box is disabled with the reason.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 6; §5.4, wireframe 4; slice 12; D4)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Must not change: votes stay append-only with corrections (E03); the hire gate stays on the server.
