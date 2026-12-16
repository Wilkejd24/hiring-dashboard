---
id: 2
type: story
title: "Sidebar, top bar and phone tab bar"
parent: epic-visual-redesign
covers: [E10-REQ-0201, E10-REQ-0202, E10-REQ-0203, E10-REQ-0204, E10-REQ-0205, E10-REQ-0206, E10-REQ-0207]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Sidebar, top bar and phone tab bar

## Description

Replaces the staff header with the Clear-sidebar shell: a left sidebar on laptops, a top bar with search, and a bottom tab bar on phones, on the warm-grey staff background.

**Lane:** A. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0201 — Sidebar:** At 760px and wider, the staff layout shall show the 232px sidebar from DESIGN.md "Sidebar": shield mark with "Hiring" and "Christ Community Church", nav items Needs you (with a count pill only if the count is available without adding a database query to every staff page; otherwise no count — do not slow page loads, the perf work owns load time), Roles and Settings (same items and permissions as today's header), up to five open roles with active counts (same rule: only from data the layout already has, else role names only, or leave the shortcuts out), and the user (avatar, name, app role) opening a menu with Sign out.
- **E10-REQ-0202 — Top bar:** At 760px and wider, a 64px top bar shall hold the search field (same form and behaviour as `HeaderSearch`, with a `Search` icon and `/` hint that focuses it).
- **E10-REQ-0203 — Phone:** Below 760px, the top bar shall be 56px with the shield mark, the search button and the avatar menu (name, app role, Sign out), and a fixed bottom tab bar shall show Needs you, Roles, Search and Settings (each only when the user has it today), the active item in `--accent`; the layout shall set `--tabbar-h` to 64px plus the safe area and pad the page bottom by it.
- **E10-REQ-0204 — Active item:** The nav item for the current section shall have `aria-current="page"` and the active style.
- **E10-REQ-0205 — Background:** Staff pages shall use `--bg`; content max width 1160px; page padding 32px (16px on phones).
- **E10-REQ-0206 — Banner:** The test-data banner shall keep its text and testid, restyled as a `warning` strip above the shell.
- **E10-REQ-0207 — Names kept:** The header menu and search controls shall keep their accessible names ("Menu", "Search candidates" and the menu items) so `tests/e2e/usability.spec.ts` and `sign-in.spec.ts` keep passing; update only the header-layout assertions in `usability.spec.ts` that measured the old header height.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/layout.tsx`
- `app/(staff)/header-menu.tsx`
- `app/(staff)/header-search.tsx`
- `app/(staff)/sidebar.tsx` (new)
- `app/(staff)/tab-bar.tsx` (new)
- `app/(staff)/nav-items.ts` (new, if needed)
- `tests/e2e/usability.spec.ts` (header section only; line ~208 `bg-porcelain` belongs to story 8)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Laptop | 1280×800, any staff page | Sidebar, top bar, active nav item, user menu with Sign out | e2e + screenshot |
| Phone | 390×844 | 56px top bar, 4-item tab bar, last content not hidden behind it | e2e |
| Count | If shown | Matches the Needs you page total; no new query per page | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, the tab bar sits above the home indicator, the search button opens the search field with the keyboard's Search key, and the avatar menu signs out.
