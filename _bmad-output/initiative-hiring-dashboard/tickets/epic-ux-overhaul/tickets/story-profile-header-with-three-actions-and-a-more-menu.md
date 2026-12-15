---
id: 8
type: story
title: "Profile header with three actions and a More menu"
parent: epic-ux-overhaul
covers: [E07-REQ-09, E07-REQ-10, E07-REQ-11, E07-REQ-12, E07-REQ-13, E07-REQ-14, E07-REQ-15, E07-REQ-16, E07-REQ-17, E07-REQ-18, E07-REQ-19]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Profile header with three actions and a More menu

## Description

The profile header holds the three actions everyone uses (Move, Message, Note) and a More menu for rare tools, so records, holds, archive and delete stop competing with daily work.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Candidate profile header (laptop and iPhone), its dialogs.
**Source:** UX overhaul review — Findings 2, 5a; §5.4, §11.1; slice 8.

## Requirements

- **E07-REQ-09 — Header content:** The profile header shall show the name, the stage or the outcome with its reason, the rating as a dropdown, and the last contact.
- **E07-REQ-10 — Three actions:** The profile header shall show Move ▾ (or Reopen…), Message and Note to users with the matching permission, and no other buttons.
- **E07-REQ-11 — Message action:** WHEN a user selects Message, the hiring dashboard shall open the existing send-message dialog without scrolling the page.
- **E07-REQ-12 — Note action:** WHEN a user selects Note, the hiring dashboard shall open a note composer in a dialog, or a bottom sheet below 760px, that saves through the existing note action.
- **E07-REQ-13 — More menu:** The ⋯ More menu shall hold Edit details, Records and legal hold, Download record (ZIP), Setup version, Committee links, and Other applications, each shown only with its permission.
- **E07-REQ-14 — Danger group:** The ⋯ More menu shall end with a separated group holding Archive… (candidate.archive) and Delete permanently… (candidate.delete).
- **E07-REQ-15 — Destructive button:** The Delete permanently dialog shall style its confirm button in Clay with white bold text, keeping the typed-name check.
- **E07-REQ-16 — Archived read-only:** WHILE a candidate is archived, the profile shall hide every write control except Unarchive and say "Archived. Read-only until you unarchive."
- **E07-REQ-17 — Open by address:** WHEN the profile address carries open=message, open=note or open=move, the hiring dashboard shall open that dialog on load for a user allowed to use it.
- **E07-REQ-18 — Phone actions:** Below 760px, the hiring dashboard shall show Move, Message and Note in a bar fixed to the bottom, each at least 44px tall.
- **E07-REQ-19 — Cards removed:** The profile shall no longer show the Records card, the On share links chips or the Setup version line outside the More menu.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx (header)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-header.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/more-menu.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/rating-control.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/records-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/archive-controls.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/edit-details-dialog.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/notes-card.tsx (composer only)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx (send dialog trigger only)`
- `tests/e2e/profile.spec.ts and specs that click the moved controls`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-10 | Hiring manager opens a candidate | Header buttons: Move ▾, Message, Note, ⋯ only | e2e |
| E07-REQ-14 | Admin opens ⋯ More | Archive… and Delete permanently… last, below a divider | e2e |
| E07-REQ-16 | Archived candidate | No Upload, Write, Record vote or Add feedback; Unarchive shown | e2e |
| E07-REQ-17 | /roles/…/applications/…?open=note | Note composer open on load | e2e |
| E07-REQ-13 | Interviewer opens ⋯ More | No records, hold, export, archive or delete items | e2e |

Verify: On iPhone Safari, open a finalist: the header shows the name, stage and rating, and Move, Message and Note sit in a bar at the bottom that stays put while scrolling and is not hidden by the Safari toolbar. Tap Note, write a line and save; the sheet closes and the note appears. Open ⋯ More and check Archive… and Delete permanently… sit at the end below a line. On a laptop in Safari, tab through the header and the More menu with the keyboard; focus is visible and Escape closes the menu.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open a finalist: the header shows the name, stage and rating, and Move, Message and Note sit in a bar at the bottom that stays put while scrolling and is not hidden by the Safari toolbar. Tap Note, write a line and save; the sheet closes and the note appears. Open ⋯ More and check Archive… and Delete permanently… sit at the end below a line. On a laptop in Safari, tab through the header and the More menu with the keyboard; focus is visible and Escape closes the menu.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Findings 2, 5a; §5.4, §11.1; slice 8)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Must not change: who may archive, delete, hold or export; the typed-name check; every access event (INV-9).
