---
id: 15
type: story
title: "Share selected candidates"
parent: epic-ux-overhaul
covers: [E07-REQ-88, E07-REQ-89, E07-REQ-90, E07-REQ-91]
okrs: [OKR-3]
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [7, 4]
refined: true
hitl: false
risk: low
---

# Share selected candidates

## Description

The hiring manager ticks candidates in the list and shares them with the committee in one step.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Role page candidate list; create committee link dialog.
**Source:** UX overhaul review — §3 share task; slice 15.

## Requirements

- **E07-REQ-88 — Select:** The list shall let users with share_link.manage tick open candidates and show "N selected · Share with committee".
- **E07-REQ-89 (OKR-3) — Prefilled:** WHEN the user selects Share with committee, the create-link dialog shall open with the ticked candidates chosen.
- **E07-REQ-90 — Add to link:** The selection bar shall also offer adding the ticked candidates to an existing active link.
- **E07-REQ-91 — Copy once:** WHEN a link is created, the hiring dashboard shall copy its address and show it once with a Copied confirmation.

## Invariants & Boundaries

- Binding invariants: `INV-1`, `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/candidate-list.tsx`
- `app/(staff)/roles/[roleId]/share-links-card.tsx (create dialog reuse)`
- `tests/e2e/share-link.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-89 | Tick 3, Share | Dialog lists the 3 | e2e |
| E07-REQ-90 | Tick 1, add to Personnel committee | Link has 4 | e2e |

Verify: On iPhone Safari, tick two candidates and share them: the selection bar stays above the Safari toolbar, the new link copies to the clipboard, and pasting it in Notes shows the /r# address.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, tick two candidates and share them: the selection bar stays above the Safari toolbar, the new link copies to the clipboard, and pasting it in Notes shows the /r# address.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§3 share task; slice 15)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Parked: bulk Move to… for a selection (review §5.3) — left out to keep this story small; revisit after story 7.14.
