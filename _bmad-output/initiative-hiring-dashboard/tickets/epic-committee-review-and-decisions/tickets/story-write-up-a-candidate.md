---
id: 1
type: story
title: "Write up a candidate"
parent: epic-committee-review-and-decisions
covers: [E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-04, E03-REQ-05, E03-REQ-06, E03-REQ-07, E03-REQ-47, E03-REQ-49, E03-REQ-50]
okrs: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, docs/brand/DESIGN.md]
after: [epic-candidate-profiles-and-notes]
refined: false
hitl: false
risk: medium
---

# Write up a candidate

## Description

The hiring manager and Chad write each candidate's writeup on the profile: what they think of the candidate, and which areas the committee should ask about. Saves never overwrite a co-author's newer text, and the history shows who changed it. This story also adds every Epic 3 history kind (AD-30) so later stories need no enum migration.

## Requirements

- **E03-REQ-01 — Write a writeup:** The hiring dashboard shall let the hiring manager write one candidate writeup per application.
- **E03-REQ-02 — Writeup parts:** The hiring dashboard shall keep each candidate writeup as two texts: "What we think" and "Questions for the committee".
- **E03-REQ-03 — Chad co-writes:** The hiring dashboard shall let interviewers edit the candidate writeup.
- **E03-REQ-04 — Writeup history:** WHEN a user saves a changed candidate writeup, the hiring dashboard shall add a history entry with the user and time.
- **E03-REQ-05 — Stale save:** IF a user saves a candidate writeup that another user changed after the first user opened it, THEN the hiring dashboard shall refuse the save and show the newer text.
- **E03-REQ-06 — Writeup on the profile:** The hiring dashboard shall show the candidate writeup on the profile with the name of its last editor and the time.
- **E03-REQ-07 — Writeup limit:** IF a writeup text is longer than 10,000 characters, THEN the hiring dashboard shall refuse the save.
- **E03-REQ-47 — Every access recorded:** The hiring dashboard shall read and change writeups only through the data access layer from E01.
- **E03-REQ-49 — Interviewer limits:** IF a user without `writeup.write` tries to save a writeup, THEN the hiring dashboard shall refuse it and record the refusal.
- **E03-REQ-50 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this story.
- **Empty writeup:** IF both writeup texts are empty on the first save, THEN the hiring dashboard shall refuse the save.
- **Unchanged save:** WHEN a user saves a writeup with the same two texts, the hiring dashboard shall record no history entry and no audit event.
- **Permission row:** The hiring dashboard shall check `writeup.write`, granted to hiring manager, admin and interviewer.
- **Audit names:** The data access layer shall record `writeup.updated` with ids and the new version only.
- **Ended applications:** The hiring dashboard shall keep the writeup editable on Declined, Withdrew and Hired applications.
- **Stage-number colour (Epic 2 A4):** The hiring dashboard shall show the setup page's stage numbers in `#6d6a66`.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: Epic 2's notes, rating, moves and history behaviour; this story adds a card and history kinds.
- Must not change: no share link, feedback or votes (S2–S4); the writeup is staff-only until S2.
- Must not change: audit details hold ids, enum values and counts only; writeup text never enters audit or history (AD-4, AD-30).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-01, E03-REQ-02, E03-REQ-06 | Hiring manager writes both parts on Sam's profile | Writeup card shows both texts, "Last changed by <name> · <time>" | End-to-end test |
| E03-REQ-03 | Test interviewer edits the questions | Saved; card names the interviewer | End-to-end test |
| E03-REQ-04 | Two changed saves, then one unchanged | Two `writeup_updated` history entries; the unchanged save adds none | Integration test |
| E03-REQ-05 | Save with base version 1 after another user saved version 2 | Refused with code `conflict`; response carries version 2's texts; nothing written | Integration test |
| E03-REQ-07, Empty writeup | 10,001 characters; both empty on first save | Both refused with field messages | Integration test |
| E03-REQ-49 | A user whose role lacks `writeup.write` saves | Refused; `refused` event `writeup.updated` in the access log | Negative test |
| E03-REQ-50 | Admin saves a writeup | Allowed | Integration test |
| Audit names | Any save | `writeup.updated` with `applicationId`, `version`; no text | Integration test |
| E03-REQ-47 | Query paths run as `hiring_app` | All pass under the app role | Integration test (existing harness) |
| Migration | `0011` on a database at `0010` | Adds `candidate_writeup` and seven history kinds; old code unaffected | Migration test |

Verify: On the deployed preview, the hiring manager writes a writeup, a test interviewer adds a question, a stale save from the first tab is refused with the newer text shown, and the history lists both saves.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, section Journeys and flows (E03-UJ-1)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md (AD-29, AD-30)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#notes-rating-and-history)
- design — docs/brand/DESIGN.md (App typography (staff app), Interactive states)

## Notes

- Decision: 2026-12-15 adopted verbatim from the epic PRD's slice map (S1). First because it is small, useful alone (it replaces the writeup document) and carries the history kinds S2–S4 use.
- Decision: 2026-12-15 the writeup card sits at the top of the profile's right column, above Notes: it is the team's joint view; notes are each person's own.
- Decision: 2026-12-15 one row per application with an integer version (AD-29); the stale-save check compares the version the editor opened with the stored one.
- Decision: 2026-12-15 new permission `writeup.write` rather than widening `writeup.manage` to interviewers (AD-29).
- Open question: the hiring manager's Q1 (does Chad edit?) and Q2 (two parts?) — recommended answers are written above; adjust before building if they differ.
