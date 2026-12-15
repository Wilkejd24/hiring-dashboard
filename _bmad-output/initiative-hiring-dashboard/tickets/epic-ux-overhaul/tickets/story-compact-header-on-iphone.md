---
id: 3
type: story
title: "Compact header on iPhone"
parent: epic-ux-overhaul
covers: [E07-REQ-94, E07-REQ-95, E07-REQ-96, E07-REQ-97, E07-REQ-98, E07-REQ-99]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Compact header on iPhone

## Description

On a phone the staff header shrinks to one row with search and menu icons, giving the page back about 150px on every screen.

**Lane:** Lane C — header, settings, applicant pages, records. **Data:** no data change (no migration, no new table or column).
**Screens:** Staff header on every staff page.
**Source:** UX overhaul review — Finding 5; §5.1; slice 3; D6.

## Requirements

- **E07-REQ-94 — One row:** Below 760px, the staff header shall be one row of at most 64px with the wordmark, a search button and a menu button.
- **E07-REQ-95 — Menu:** WHEN a user opens the menu, the hiring dashboard shall show the navigation, the user's name and app role, and Sign out.
- **E07-REQ-96 — Search:** WHEN a user taps the search button, the hiring dashboard shall show a full-width search field with focus.
- **E07-REQ-97 — Banner:** Below 760px, the test-data banner shall read "Test data only" on one line.
- **E07-REQ-98 — Laptop:** At 760px and wider, the header shall keep inline navigation and search, with Sign out inside a name ▾ menu.
- **E07-REQ-99 — Accessible:** The menu and search buttons shall have accessible names, trap focus while open and close on Escape.

## Invariants & Boundaries

- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/layout.tsx`
- `app/(staff)/header-menu.tsx (new)`
- `app/(staff)/header-search.tsx (new)`
- `app/globals.css`
- `tests/e2e/usability.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-94 | 390×844 | Header height ≤ 64px | e2e |
| E07-REQ-95 | Tap menu, Escape | Opens, then closes with focus back on the button | e2e |

Verify: On iPhone Safari, on any staff page the header is one row; the menu opens and closes, VoiceOver reads "Menu" and "Search candidates", and the search keyboard shows a Search key that submits.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, on any staff page the header is one row; the menu opens and closes, VoiceOver reads "Menu" and "Search candidates", and the search keyboard shows a Search key that submits.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 5; §5.1; slice 3; D6)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- None.
