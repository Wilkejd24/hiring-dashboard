---
id: 4
type: story
title: "Candidate list fits an iPhone"
parent: epic-ux-overhaul
covers: [E07-REQ-69, E07-REQ-70, E07-REQ-71, E07-REQ-72, E07-REQ-73]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [5]
refined: true
hitl: false
risk: medium
---

# Candidate list fits an iPhone

## Description

On a phone each candidate is a two-line row with no sideways scrolling, and on a laptop the list shows fewer, more useful columns.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Role page candidate list (laptop and iPhone).
**Source:** UX overhaul review — Finding 5; §5.3; slice 4; D6.

## Requirements

- **E07-REQ-69 — Phone rows:** Below 760px, the role page shall show each candidate as two lines: name and rating, then stage and the Needs-you chip or last contact.
- **E07-REQ-70 — No sideways scroll:** At 390px wide, the role page shall not scroll sideways.
- **E07-REQ-71 — Laptop columns:** At 760px and wider, the list shall show Name, Stage, Rating, Needs you, Last contact and Added by default.
- **E07-REQ-72 — Columns menu:** The list shall offer Columns ▾ to show Docs, Steps, Source and Votes, remembered in that browser.
- **E07-REQ-73 — One filter:** The list shall replace the filter chips with one Showing ▾ menu holding Active, each stage, Ended, All and Archived (when any).

## Invariants & Boundaries

- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/page.tsx`
- `app/(staff)/roles/[roleId]/candidate-list.tsx (new)`
- `tests/e2e/roles.spec.ts, usability.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-70 | 390×844 viewport | document scrollWidth equals viewport width | e2e |
| E07-REQ-72 | Turn on Docs, reload | Docs column still shown | e2e |
| E07-REQ-73 | Pick Committee review | Only that stage | e2e |

Verify: On iPhone Safari, open the Youth Pastor role: every candidate shows as two lines, the No reply chip is visible without scrolling sideways, and tapping a row opens the profile. Rotate the phone; the list still fits.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open the Youth Pastor role: every candidate shows as two lines, the No reply chip is visible without scrolling sideways, and tapping a row opens the profile. Rotate the phone; the list still fits.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 5; §5.3; slice 4; D6)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- None.
