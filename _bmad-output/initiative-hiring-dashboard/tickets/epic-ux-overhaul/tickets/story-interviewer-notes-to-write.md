---
id: 18
type: story
title: "Interviewer notes to write"
parent: epic-ux-overhaul
covers: [E07-REQ-92, E07-REQ-93]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [6]
refined: true
hitl: false
risk: low
---

# Interviewer notes to write

## Description

Interviewers see on their Roles home which candidates still need their note, so Chad finds his work without opening every profile.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Roles home for interviewers.
**Source:** UX overhaul review — §5.1; slice 18; D1.

## Requirements

- **E07-REQ-92 — Notes to write:** WHEN an interviewer opens /roles, the hiring dashboard shall list open, unarchived applications past their first stage on which that user wrote no note since the current stage began.
- **E07-REQ-93 — Link:** Each row shall link to the profile with open=note.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/page.tsx`
- `src/access/needs-you.ts (notes-to-write read)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-92 | Chad, candidate moved to Interview after his last note | Listed | Integration + e2e |

Verify: On iPhone Safari, sign in as an interviewer: Notes to write sits above the roles; tapping a name opens the profile with the note composer open.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, sign in as an interviewer: Notes to write sits above the roles; tapping a name opens the profile with the note composer open.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§5.1; slice 18; D1)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- None.
