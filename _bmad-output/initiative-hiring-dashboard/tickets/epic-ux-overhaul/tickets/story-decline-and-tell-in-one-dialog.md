---
id: 13
type: story
title: "Decline and tell in one dialog"
parent: epic-ux-overhaul
covers: [E07-REQ-50, E07-REQ-51, E07-REQ-52, E07-REQ-53, E07-REQ-54, E07-REQ-55]
okrs: [OKR-2]
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [12]
refined: true
hitl: false
risk: medium
---

# Decline and tell in one dialog

## Description

Declining a candidate mid-hire offers to send the decision message in the same dialog, so nobody is left untold.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Decline dialog on the candidate profile.
**Source:** UX overhaul review — Finding 7; slice 13; D5.

## Requirements

- **E07-REQ-50 (OKR-2) — Tell choice:** WHEN a user with message.send declines a candidate with an email address, the dialog shall offer "Send the decision message now" (default) or "Add to the decision batch".
- **E07-REQ-51 — Prefilled message:** WHILE "Send now" is chosen, the dialog shall show the Not moving forward template, filled for the candidate and editable.
- **E07-REQ-52 — Order:** WHEN the user confirms, the hiring dashboard shall record the decline first, then send the message through the existing send action.
- **E07-REQ-53 — Send failure:** IF the decline saves and the send fails, THEN the dialog shall keep the decline and show the send error with Retry.
- **E07-REQ-54 — No email:** IF the candidate has no email address, THEN the dialog shall omit the choice and say "No email address — log a contact when you tell them."
- **E07-REQ-55 — Batch choice:** WHEN the user picks "Add to the decision batch", the hiring dashboard shall send nothing and leave the candidate in the Not told list.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/move-menu.tsx (decline dialog)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx (compose helpers reused)`
- `tests/e2e/decisions.spec.ts, messages.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-50 | Decline a candidate with email | Choice shown, Send now selected | e2e |
| E07-REQ-52 | Confirm with Send now | Declined and a Sent decision message; readout counts them as told | e2e |
| E07-REQ-54 | Decline a candidate without email | No choice; the no-email line | e2e |
| E07-REQ-55 | Confirm with Add to batch | No message; candidate shows Not told | Integration |

Verify: On iPhone Safari, decline a candidate and keep Send now: the editable message is readable without zooming, the keyboard does not cover the Confirm button, and the Activity tab shows the decline and the sent message.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, decline a candidate and keep Send now: the editable message is readable without zooming, the keyboard does not cover the Confirm button, and the Activity tab shows the decline and the sent message.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 7; slice 13; D5)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Replaces the follow-up offer of E05-REQ-38 for declines; the hire follow-up offer stays as it is.
