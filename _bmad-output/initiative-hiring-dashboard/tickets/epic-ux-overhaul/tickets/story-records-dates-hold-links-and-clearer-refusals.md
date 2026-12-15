---
id: 19
type: story
title: "Records dates, hold links and clearer refusals"
parent: epic-ux-overhaul
covers: [E07-REQ-105, E07-REQ-106, E07-REQ-107]
okrs: []
invariants: [INV-6, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [16]
refined: true
hitl: false
risk: low
---

# Records dates, hold links and clearer refusals

## Description

Purge dates match the church calendar, holds link to what they hold, and refusing to remove a stage names the archived candidates in it.

**Lane:** Lane C — header, settings, applicant pages, records. **Data:** no data change (no migration, no new table or column).
**Screens:** Settings › Records and holds, ⋯ More › Records on the profile (date format only), role Setup stage editor.
**Source:** UX overhaul review — §11.2 R1, R2, R5; slice 19.

## Requirements

- **E07-REQ-105 — Church-time purge date:** The hiring dashboard shall show each purge date as the Central-time date on which the daily purge will run for that record.
- **E07-REQ-106 — Hold links:** Records and holds shall link each candidate hold to the candidate's newest application and each role hold to the role.
- **E07-REQ-107 — Archived in refusal:** IF a stage cannot be removed and archived candidates are in it, THEN the refusal shall give the archived count and link the role's Archived filter.

## Invariants & Boundaries

- Binding invariants: `INV-6`, `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/settings/records/*`
- `app/(staff)/format.ts`
- `src/hiring/roles.ts (stage-removal message)`
- `app/(staff)/roles/[roleId]/setup/stage-editor.tsx`
- `tests/integration/roles*.test.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-105 | Record whose purge runs 05:00 UTC on Feb 2 | Shows the Central date of that run | Unit |
| E07-REQ-107 | Remove Applied with 2 in it, 1 archived | "2 candidates are in it, 1 of them archived…" | Integration |

Verify: On the preview in Safari, open Records and holds and tap a candidate hold; the profile opens. Compare a purge date with the church calendar; it is the day the purge runs in Central time.

### Safari and iPhone check (person, on the preview)

On the preview in Safari, open Records and holds and tap a candidate hold; the profile opens. Compare a purge date with the church calendar; it is the day the purge runs in Central time.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§11.2 R1, R2, R5; slice 19)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- R3 (instant background-check badge) is in story 7.11 and R4 (stuck personal-link wording) in story 7.10, because those files belong to lane A.
- Must not change: archived candidates still block a stage's removal (review §11.2 R5).
