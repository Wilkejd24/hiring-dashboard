---
id: 6
type: story
title: "Needs-you home"
parent: epic-ux-overhaul
covers: [E07-REQ-76, E07-REQ-77, E07-REQ-78, E07-REQ-79, E07-REQ-80, E07-REQ-81, E07-REQ-82]
okrs: [OKR-2]
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [5, 16]
refined: true
hitl: false
risk: medium
---

# Needs-you home

## Description

Hiring managers and admins land on one list of the people who need them, grouped by role, with the action one tap away; interviewers keep Roles.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Home (/) for hiring managers and admins; header navigation.
**Source:** UX overhaul review — Finding 1; §5.2, wireframe 1; slice 6; D1.

## Requirements

- **E07-REQ-76 — Landing:** WHEN a user with candidate.manage opens /, the hiring dashboard shall show Needs you; WHEN any other staff user opens /, it shall redirect to /roles.
- **E07-REQ-77 — Grouped:** Needs you shall group rows by role, each group headed by the role title, status and "N active · M need you".
- **E07-REQ-78 — Rows:** Each row shall show the person, their reason chips and one action link for the first reason.
- **E07-REQ-79 — Actions:** The action links shall open the profile with open=message, open=move or tab=overview, or the decision batch page for Not told.
- **E07-REQ-80 (OKR-2) — Ended roles:** For a Filled or Closed role with Not told applications, Needs you shall show one row "N not told" with Send decision messages.
- **E07-REQ-81 — Empty:** WHEN nothing needs the user, Needs you shall say "Nothing needs you right now." and link each open role.
- **E07-REQ-82 — Navigation:** The header shall show Needs you as the first navigation item to users with candidate.manage.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/page.tsx`
- `app/(staff)/needs-you/*.tsx (new components)`
- `app/(staff)/layout.tsx (one nav item; lane C owns the file)`
- `tests/e2e/needs-you.spec.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-76 | Hiring manager opens /; interviewer opens / | Needs you; /roles | e2e |
| E07-REQ-78 | Seeded data | Maya: Next step waiting → Move to Consistory vote | e2e |
| E07-REQ-80 | Filled role with 3 declined untold | "3 not told" row | e2e |

Verify: On iPhone Safari, sign in as the hiring manager: Needs you is the first screen, each row fits the width, and tapping Message on an overdue candidate opens the profile with the message dialog already open.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, sign in as the hiring manager: Needs you is the first screen, each row fits the width, and tapping Message on an overdue candidate opens the profile with the message dialog already open.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 1; §5.2, wireframe 1; slice 6; D1)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Touches `app/(staff)/layout.tsx`, which lane C owns: add only the Needs you nav item, after 7.16 has merged.
