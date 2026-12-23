---
type: story
title: Review new applicants one at a time
parent: epic-today
created: 2026-12-22
updated: 2026-12-22
---

# Story 18.2: Review

As a hiring manager, I want to go through a role's new applicants one after another, so deciding about them takes one screen.

## Scope

- `/roles/{id}/review`, from Review on Today and "Review new applicants" in the role's ⋯ menu (Open and On hold roles).
- The same "New" rule as Today and the role's chips: first stage, no rating or note. Oldest first.
- Resume and answers side by side (two tabs below 760px), rating, Add note, Decline…, Skip for now, Move to the next stage. Actions stay in view.
- Existing actions, dialogs and rules. Nothing is emailed unless the person chooses it in the Decline dialog.

## Acceptance

- The person on screen is in the address: Back and reload show the same person; someone already decided shows that, with only Next.
- Rating or a note does not move on. Move, Decline and Skip show the next new applicant; "2 of 5" counts the ones behind plus those still ahead.
- The end says how many skipped are still new and links to the board.
- Only the person shown has their profile and resume read and logged; nothing is loaded ahead.
- Managers only, within the role limit. A GET changes nothing.
