---
id: 4
type: story
title: "Roles list and candidate list restyle"
parent: epic-visual-redesign
covers: [E10-REQ-0401, E10-REQ-0402, E10-REQ-0403, E10-REQ-0404, E10-REQ-0405, E10-REQ-0406]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [3]
refined: true
hitl: false
risk: medium
---

# Roles list and candidate list restyle

## Description

Restyles /roles and a role's Candidates tab: a page header with chips and actions, text tabs, a segmented Showing filter, and a clean table with avatars and a not-opened dot.

**Lane:** B. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0401 — Roles list:** /roles shall show one card per status group with a table (role, flags as neutral chips, active count and chips, opened date), rows as links, and "New role" as the primary action; Open and Draft tables share column widths.
- **E10-REQ-0402 — Role header:** The role page header shall show breadcrumbs, the title with status and flag chips, a muted facts line (opened date, active, need you), and actions right (Import CSV secondary, Add candidate primary, More icon button keeping its name).
- **E10-REQ-0403 — Filter:** The Showing menu and Needs-you filter shall render as a `SegmentedControl` on laptops (same options, same URLs) and keep the menu on phones if needed; names kept.
- **E10-REQ-0404 — Table:** The candidate table shall follow DESIGN.md "Table and list row": avatar + name (+ email line), stage without wrapping, rating chip, reason chips (max three, then "+n"), last contact and added in tabular numbers; "Not opened" becomes an `info` dot with a visually hidden "Not opened" label; Columns becomes a ghost button in the toolbar row.
- **E10-REQ-0405 — Selection bar:** The selection bar shall sit above `--tabbar-h` on phones.
- **E10-REQ-0406 — Dialogs:** New role and Add candidate dialogs and the status menu shall use the shared dialog and menu looks.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/roles/page.tsx`
- `app/(staff)/roles/new-role-dialog.tsx`
- `app/(staff)/roles/[roleId]/page.tsx`
- `app/(staff)/roles/[roleId]/role-header.tsx`
- `app/(staff)/roles/[roleId]/candidate-list.tsx`
- `app/(staff)/roles/[roleId]/columns-shell.tsx`
- `app/(staff)/roles/[roleId]/showing-menu.tsx`
- `app/(staff)/roles/[roleId]/selection.tsx`
- `app/(staff)/roles/[roleId]/status-menu.tsx`
- `app/(staff)/roles/[roleId]/add-candidate-dialog.tsx`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Not opened | Unopened candidate | Dot visible; screen reader reads "Not opened" | e2e |
| Phone | 390 wide | Two-line rows, no sideways scroll | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, the candidate list has no sideways scrolling and the selection bar sits above the tab bar.
