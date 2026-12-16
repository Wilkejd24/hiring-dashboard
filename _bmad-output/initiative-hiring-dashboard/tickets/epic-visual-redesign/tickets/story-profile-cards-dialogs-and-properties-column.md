---
id: 7
type: story
title: "Profile cards, dialogs and Properties column"
parent: epic-visual-redesign
covers: [E10-REQ-0701, E10-REQ-0702, E10-REQ-0703, E10-REQ-0704, E10-REQ-0705, E10-REQ-0706]
okrs: []
invariants: []
context: [_bmad-output/initiative-hiring-dashboard/ux-redesign/ux-redesign-review.md, _bmad-output/initiative-hiring-dashboard/ux-redesign/mockups/redesign.html, docs/brand/DESIGN.md]
after: [5]
refined: true
hitl: false
risk: medium
---

# Profile cards, dialogs and Properties column

## Description

Restyles every profile card and profile dialog to the shared card, empty-state and dialog looks, and adds the Properties column on wide screens.

**Lane:** C. **Data:** no data change (no migration, no new table or column).
**Source:** UX redesign review (direction A, picked 2026-12-16); DESIGN.md Part 2; mockup `redesign.html?d=a`.

## Requirements

- **E10-REQ-0701 — Cards:** Resume/documents, notes, writeup, committee, messages, history, activity, steps, answers, assessments, records, safeguard checklist, onboarding and welcome editor shall use `Card` with a header (title, count, ghost actions; names kept); no card inside a card.
- **E10-REQ-0702 — Empty states:** Each card's empty text shall use `EmptyState` with its existing words and action.
- **E10-REQ-0703 — Properties:** At 1280px and wider, the Overview's right column shall become a sticky Properties panel (stage, rating, email, phone, applied, source, background check, votes) with Writeup and Committee under it; below 1280px it stays At a glance as today.
- **E10-REQ-0704 — Dialogs:** Hired, change start date, edit details, correct contact, note, archive and delete dialogs shall use the shared dialog; Delete permanently is a `danger` button (update the colour check in `tests/e2e/delete-candidate.spec.ts`).
- **E10-REQ-0705 — Held messages:** The held-message controls (Cancel message, Send now, timer) shall use chips and ghost buttons.
- **E10-REQ-0706 — Native controls:** The background-check select and file inputs shall use the shared select and file looks.

## Invariants & Boundaries

- Must not change: behaviour, routes, server actions, permissions in `src/identity/permissions.ts`, audit events, `data-testid`s, and anything under `src/`, `db/` or `worker.ts`.
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge; the "Never" list (no scoring, no AI ranking; the rating never orders or filters work).
- Accessible names stay exactly as today (epic rule 2). A glyph that becomes an icon keeps the control's old name.
- Only tokens and `app/ui/` pieces from story 1; no new hex values in class names (DESIGN.md Part 2).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx` (Overview columns and Properties panel)
- `app/(staff)/roles/[roleId]/applications/[applicationId]/activity.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/answers-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/archive-controls.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/assessments-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/change-start-date-dialog.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/committee-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/correct-contact-dialog.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/document-viewer.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/documents-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/edit-details-dialog.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/hired-dialog.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/history-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/messages-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/note-dialog.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/notes-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/onboarding-section.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/onboarding-submissions.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/overview-document.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/records-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/safeguard-checklist-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/steps-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/welcome-editor.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/writeup-card.tsx`
- `app/(staff)/roles/held-controls.tsx`
- `tests/e2e/delete-candidate.spec.ts` (danger colour check only)

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Properties | 1280 and 1440 wide | Properties panel right, sticky on scroll | screenshot |
| Empty | Candidate with no documents | EmptyState with icon and action | e2e |
| Delete | Delete dialog | Danger fill `#99402F` | e2e |
| All | `npm run typecheck`, `npm run lint`, `npm test`, full `npm run e2e -- --trace off` | All pass | CI + local |
| Look | 1280 and 390 wide, made-up data | Before/after screenshots in the PR match DESIGN.md Part 2 and the mockup | screenshot |

### Safari and iPhone check (person, on the preview)

On iPhone Safari, the Hired dialog opens as a bottom sheet and the date field opens the date picker.
