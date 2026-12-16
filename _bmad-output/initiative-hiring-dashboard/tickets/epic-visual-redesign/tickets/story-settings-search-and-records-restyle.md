---
id: 6
type: story
title: "Settings, search and records pages restyle"
parent: epic-visual-redesign
covers: [E10-REQ-0601, E10-REQ-0602, E10-REQ-0603, E10-REQ-0604, E10-REQ-0605]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [2]
refined: true
hitl: false
risk: low
---

# Settings, search and records pages restyle

## Description

Restyles Settings (one title per page, tabs as sections), users, templates, onboarding templates, access log, records and holds, search results and the refused page with the shared card, table, chip and empty-state looks.

**Lane:** A. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0601 — One title:** Each Settings page shall show one h1 and the tabs; the "Settings" eyebrow goes.
- **E10-REQ-0602 — Lists:** Template, user, onboarding template and access-log lists shall be cards with table rows per DESIGN.md; row actions become ghost buttons (names kept) or a More menu only where three or more actions repeat.
- **E10-REQ-0603 — Search:** Search results shall use list rows with avatars and highlighted snippets; the role filter a select with the shared look.
- **E10-REQ-0604 — Records:** Records and holds and the export page shall use cards, tables and chips; hold controls use the shared dialog.
- **E10-REQ-0605 — Empty:** Every empty list shall use `EmptyState`.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/settings/**`
- `app/(staff)/search/page.tsx`
- `app/(staff)/search/role-filter.tsx`
- `app/(staff)/records/**`
- `app/(staff)/access-log/page.tsx`
- `app/(staff)/templates/page.tsx`
- `app/(staff)/users/**`
- `app/(staff)/refused.tsx`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Settings | Each tab | One h1; tabs active state | e2e + screenshot |
| Phone | 390 wide | No sideways scroll on any settings page | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, each Settings tab fits without sideways scrolling.
