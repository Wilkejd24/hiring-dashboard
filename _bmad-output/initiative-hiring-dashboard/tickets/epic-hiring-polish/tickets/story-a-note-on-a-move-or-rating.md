---
id: 3
type: story
title: "A note on a move or rating"
parent: epic-hiring-polish
covers: [E09-REQ-07, E09-REQ-08, E09-REQ-09, E09-REQ-10, E09-REQ-26, E09-REQ-27]
okrs: []
invariants: [INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md]
after: [2]
refined: true
hitl: false
risk: low
---

# A note on a move or rating

## Description

When someone moves a candidate or changes the rating, they can add an optional one-line note that shows on the timeline.

**Lane:** A. **Size:** S. **Data:** No (history already has a reason column). **Personal data:** Low: free-text staff notes about a candidate, like existing notes.
**Screens:** Move dialog; rating control; activity timeline.

## Requirements

- **E09-REQ-07 — Note on a move:** The Move dialog shall offer an optional note of up to 300 characters, saved on the stage-change history entry.
- **E09-REQ-08 — Note on a rating:** WHEN a user changes the rating, the hiring dashboard shall offer an optional note of up to 300 characters, saved on the rating history entry.
- **E09-REQ-09 — Shown on the timeline:** The activity timeline shall show a move's or rating's note under that entry.
- **E09-REQ-10 — Optional stays optional:** The hiring dashboard shall never require a note for a forward move (Epic 7 story 14 unchanged).
- **E09-REQ-26 — Access:** Every read and write in this epic shall go through the data access layer, recording events with ids, enums and counts only (INV-9).
- **E09-REQ-27 — Copy:** No UI copy shall name a vendor or a real person.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx (note field)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/rating-control.tsx (note field)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/history-card.tsx (show note)`
- `src/hiring/moves.ts and src/access/moves.ts (accept note)`
- `src/hiring/candidates.ts (rating note)`
- `tests/integration/moves.test.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E09-REQ-07 | Move with a note | Note on the history entry | Integration |
| E09-REQ-10 | Forward move, no note | Allowed | Integration |
| E09-REQ-07 | 301 characters | Refused | Integration |

Verify: On the preview, move a candidate with the note "strong phone call" and see it under the move on the timeline.

### Safari and iPhone check (person, on the preview)

On the preview, move a candidate with the note "strong phone call" and see it under the move on the timeline.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-hiring-polish/epic-hiring-polish.md, section Requirements
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- The note is stored as the history entry's `reason`; the access log never holds its text (AD-4).
