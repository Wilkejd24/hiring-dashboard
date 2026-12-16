---
id: 8
type: story
title: "Role setup, import, committee and decisions restyle"
parent: epic-visual-redesign
covers: [E10-REQ-0801, E10-REQ-0802, E10-REQ-0803, E10-REQ-0804, E10-REQ-0805]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Role setup, import, committee and decisions restyle

## Description

Restyles the role Setup tab (stepped setup, stage and steps editors), the CSV import wizard, the Committee link tab (share links) and the decision batch page.

**Lane:** D. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0801 — Setup:** The stepped setup shall show its steps as a left list on laptops (a `Stepper`-style list) with cards for each step; inputs, selects and buttons use the shared looks.
- **E10-REQ-0802 — Stage editor:** Stage rows shall be list rows with a `GripVertical` drag handle (cursor and touch-action kept) and icon buttons (names kept); the dragged-row highlight may change colour, and this story may update the `bg-porcelain` class check in `tests/e2e/usability.spec.ts` (~line 208) to match.
- **E10-REQ-0803 — Import:** The import wizard shall use cards, a table preview and chips for row status.
- **E10-REQ-0804 — Committee link:** Share-link cards shall use cards, chips (active, revoked) and ghost actions.
- **E10-REQ-0805 — Decisions:** The decision batch shall use a table with chips and the held-message look from story 1 classes.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/roles/[roleId]/setup/**`
- `app/(staff)/roles/[roleId]/import/**`
- `app/imports/**` (if any UI)
- `app/(staff)/roles/[roleId]/committee/page.tsx`
- `app/(staff)/roles/[roleId]/share-links-card.tsx`
- `app/(staff)/roles/[roleId]/decisions/**`
- `tests/e2e/usability.spec.ts` (stage-row class check ~line 208 only)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Drag | Reorder a stage | Works by mouse and keyboard as today | e2e |
| Import | Sample CSV | Preview table with row chips | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On a Mac with Safari, drag a stage to reorder it and use the keyboard reorder; both work as before.
