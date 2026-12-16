---
id: 5
type: story
title: "Profile header, stepper and phone action bar"
parent: epic-visual-redesign
covers: [E10-REQ-0501, E10-REQ-0502, E10-REQ-0503, E10-REQ-0504, E10-REQ-0505, E10-REQ-0506, E10-REQ-0507, E10-REQ-0508]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: high
---

# Profile header, stepper and phone action bar

## Description

Turns the profile's six-row header into one header card: avatar, name and rating, one muted line, contact icons, one primary Move action with Message, Note and More, the pager, a read-only stepper, and the Needs-you reasons as one callout under it. Fixes the phone action bar so it always sits above the tab bar and never covers content.

**Lane:** C. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0501 — Header:** The header card shall follow DESIGN.md "Screens: Candidate profile": 56px avatar, name (h1), rating chip, one muted line "<role> · <stage> · moved by <name> <when>", and a line of email, phone and applied date with icons.
- **E10-REQ-0502 — Actions:** The primary button shall be the existing Move control (name kept, e.g. "Move ▾"), styled primary; Message and Note secondary; More an icon button keeping its name; the pager ("n of m", Previous, Next, names kept) under the actions.
- **E10-REQ-0503 — Rating:** The rating control shall keep its label and options and look like a chip-style select.
- **E10-REQ-0504 — Stepper:** The stage strip shall become the `Stepper` (read-only), showing only the current label on phones; the "Stage n of m" phone text may go if the stepper says the same.
- **E10-REQ-0505 — Callout:** The Needs-you reasons and their actions (same links and buttons, same names) shall render as one `Callout` under the header card.
- **E10-REQ-0506 — Phone bar:** Below 760px the actions bar shall be fixed at `bottom: var(--tabbar-h)` above the tab bar, and the profile page shall pad its bottom by bar height + `--tabbar-h`, so the last card is fully visible when scrolled to the end (check with a real viewport, not a full-page screenshot).
- **E10-REQ-0507 — Menus and dialogs:** The Move menu, its Move and Decline dialogs and the More menu shall use the shared menu and dialog looks; the Decline confirm is a `danger` button.
- **E10-REQ-0508 — Tabs:** Overview, Application and Activity tabs shall use the shared tab look; names and counts kept.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` (header area and layout wrapper; story 7 owns the Overview columns)
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-header.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/stage-strip.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/needs-you-line.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-pager.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/rating-control.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/more-menu.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-tabs.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/show-all-sections.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/details-edit-button.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-dialogs.ts`
- `tests/e2e/profile.spec.ts` (header assertions only, if layout checks need it)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Phone bar | 390×844, scroll to end | Last card's last line visible above the action bar and tab bar | e2e (bounding boxes) |
| Names | Full e2e | "Move ▾" and the menu items found unchanged | e2e |
| Stepper | Committee vote | 4 done, current ring, 1 later | screenshot |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, scroll a long profile to the end: the last card is fully visible above the action bar and the tab bar; Move opens its menu as before.
