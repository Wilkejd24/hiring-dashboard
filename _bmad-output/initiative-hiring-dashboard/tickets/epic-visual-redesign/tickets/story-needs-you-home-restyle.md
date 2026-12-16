---
id: 3
type: story
title: "Needs you home restyle"
parent: epic-visual-redesign
covers: [E10-REQ-0301, E10-REQ-0302, E10-REQ-0303, E10-REQ-0304, E10-REQ-0305]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: low
---

# Needs you home restyle

## Description

Restyles the Needs you home to the mockup: a greeting line, four stat tiles, and one card per role whose rows are links with avatars, reason chips and at most one action.

**Lane:** B. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0301 — Greeting:** The page shall show a greeting line ("Good morning/afternoon/evening, <first name>" in church time) above the title "Needs you" and a muted line "<n> candidates across <m> roles".
- **E10-REQ-0302 — Stat tiles:** Four stat tiles shall show the counts of New, No reply, Next step waiting and Not told across the user's roles, each linking to the first matching role list filtered to Needs you; counts come from the data the page already loads.
- **E10-REQ-0303 — Role cards:** Each role shall be a card with title, status chip, active count and a "View role" link; each candidate row shall be a link to the profile with avatar, name, stage and reason chips, a chevron, and at most one action button (the row's existing action; "Open profile" buttons become the row link, keeping the accessible name "Open profile" on the link).
- **E10-REQ-0304 — Empty:** With nothing needing the user, the page shall show the `EmptyState` ("Nothing needs you right now.").
- **E10-REQ-0305 — Phone:** Below 760px tiles are two across and reason chips wrap under the name.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/page.tsx`
- `app/(staff)/needs-you/needs-you-home.tsx`
- `app/(staff)/needs-you/*` (new pieces)
- `tests/e2e/needs-you.spec.ts` (only if a locator must follow the row-link change)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Rows | Seeded roles | Rows link to profiles; one action at most per row | e2e |
| Tiles | Counts | Equal the sum of reason chips per kind | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, Needs you shows two tiles per row and the rows open the profile with one tap.
