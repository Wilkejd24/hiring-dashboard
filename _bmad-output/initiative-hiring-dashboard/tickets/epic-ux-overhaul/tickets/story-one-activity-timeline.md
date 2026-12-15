---
id: 10
type: story
title: "One activity timeline"
parent: epic-ux-overhaul
covers: [E07-REQ-35, E07-REQ-36, E07-REQ-37, E07-REQ-38, E07-REQ-39, E07-REQ-40, E07-REQ-41, E07-REQ-42, E07-REQ-43]
okrs: [OKR-2]
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [9]
refined: true
hitl: false
risk: medium
---

# One activity timeline

## Description

Notes, messages, logged contacts and every change appear once, in one timeline with filters, replacing the separate Messages, Notes and History cards.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Candidate profile Activity tab.
**Source:** UX overhaul review — Finding 3; §5.4, §6, §11.2 R4; slice 10.

## Requirements

- **E07-REQ-35 — One list:** The Activity tab shall list notes, messages, logged contacts, committee feedback, votes, moves, documents and steps in one list, newest first.
- **E07-REQ-36 — Once each:** The Activity tab shall show each event once: a sent message or a note shall not also appear as a separate history row.
- **E07-REQ-37 — Filters:** The Activity tab shall offer All, Notes, Messages and Changes filters, with All selected by default.
- **E07-REQ-38 — Message rows:** WHEN a user expands a message row, the hiring dashboard shall show the stored message and its existing Retry or Resend action.
- **E07-REQ-39 — Log contact:** The Activity tab shall offer Log contact at its top to users with message.send.
- **E07-REQ-40 — Author edits:** The Activity tab shall keep Edit on a note for its author only.
- **E07-REQ-41 — Stuck link message:** IF a message holding a personal link was never confirmed, THEN its row shall read "We couldn't confirm this email arrived. It held <first name>'s personal link, so we don't resend it."
- **E07-REQ-42 — New link action:** WHEN a user selects Send a new step email on that row, the hiring dashboard shall run the existing send-again action for that step.
- **E07-REQ-43 — Cards removed:** The profile shall no longer show the Messages card, the Notes card list or the History card.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/activity.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/history-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/notes-card.tsx`
- `tests/e2e/messages.spec.ts, profile.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-36 | Candidate with one sent message and one note | Two rows, not four | e2e |
| E07-REQ-37 | Pick Notes | Only notes | e2e |
| E07-REQ-41 | Step email left unconfirmed past the resend window | New wording and Send a new step email | e2e |
| E07-REQ-40 | Interviewer views a hiring manager's note | No Edit | e2e |

Verify: On iPhone Safari, open Activity on a finalist with many events: rows are readable at phone width, filters fit on one line or scroll, and expanding a message shows it in place without zooming. Write a note from the header, then check it appears at the top of Activity once.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open Activity on a finalist with many events: rows are readable at phone width, filters fit on one line or scroll, and expanding a message shows it in place without zooming. Write a note from the header, then check it appears at the top of Activity once.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 3; §5.4, §6, §11.2 R4; slice 10)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Must not change: notes are never deleted; message retry and resend rules (Epic 5); the history rows in `application_history`.
