---
id: 1
type: story
title: "Write up a candidate"
parent: epic-committee-review-and-decisions
covers: [E03-REQ-01, E03-REQ-02, E03-REQ-03, E03-REQ-04, E03-REQ-05, E03-REQ-06, E03-REQ-07, E03-REQ-51, E03-REQ-52, E03-REQ-53]
okrs: []
invariants: [INV-1, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md, docs/brand/DESIGN.md]
after: [epic-candidate-profiles-and-notes]
refined: true
hitl: false
risk: medium
---

# Write up a candidate

## Description

The hiring manager writes each candidate's writeup on the profile in four sections: summary, what we like, concerns, and questions still to answer. Saves never overwrite a newer save, and the history shows who saved each version. Interviewers read it. This story also adds every Epic 3 history kind (AD-30) so later stories need no enum migration.

## Requirements

- **E03-REQ-01 — Write a writeup:** The hiring dashboard shall let the hiring manager save one candidate writeup per application.
- **E03-REQ-02 — Four sections:** The hiring dashboard shall keep each candidate writeup as four texts: summary, what we like, concerns, and questions.
- **E03-REQ-03 — Interviewers read only:** IF an interviewer tries to save a candidate writeup, THEN the hiring dashboard shall refuse the save and record the refusal.
- **E03-REQ-04 — Writeup history:** WHEN a user saves a changed candidate writeup, the hiring dashboard shall add a history entry with the user and time.
- **E03-REQ-05 — Stale save:** IF a user saves a candidate writeup that changed after the user opened it, THEN the hiring dashboard shall refuse the save and show the newer text.
- **E03-REQ-06 — Writeup on the profile:** The hiring dashboard shall show the candidate writeup on the profile with its last editor and time.
- **E03-REQ-07 — Writeup limit:** IF a writeup text is longer than 10,000 characters, THEN the hiring dashboard shall refuse the save.
- **E03-REQ-51 — Every access recorded:** The hiring dashboard shall read and change writeups only through the data access layer from E01.
- **E03-REQ-52 — Admins:** The hiring dashboard shall give admins every hiring manager permission in this story.
- **E03-REQ-53 — Interviewer limits:** IF an interviewer tries any change in this story, THEN the hiring dashboard shall refuse it and record the refusal.
- **Empty writeup:** IF all four writeup texts are empty on the first save, THEN the hiring dashboard shall refuse the save.
- **Unchanged save:** WHEN a user saves a writeup with the same four texts, the hiring dashboard shall record no history entry and no audit event.
- **Permission row:** The hiring dashboard shall check the existing `writeup.manage`, held by hiring manager and admin.
- **Audit names:** The data access layer shall record `writeup.updated` with ids and the new version only.
- **Ended applications:** The hiring dashboard shall keep the writeup editable on Declined, Withdrew and Hired applications.
- **Stage-number colour (Epic 2 A4):** The hiring dashboard shall show the setup page's stage numbers in `#6d6a66`.

## Invariants & Boundaries

- Binding invariants: `INV-1` (Shared by choice), `INV-9` (Every access recorded)
- Must not change: Epic 2's notes, rating, moves and history behaviour; this story adds a card and history kinds.
- Must not change: no AI draft (S2), share link (S3), feedback or votes (S4); the writeup is staff-only until S3.
- Must not change: audit details hold ids, enum values and counts only; writeup text never enters audit or history (AD-4, AD-30).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-01, E03-REQ-02, E03-REQ-06 | Hiring manager writes all four sections | Card shows four headed texts, "Last changed by <name> · <time>" | End-to-end test |
| E03-REQ-03, E03-REQ-53 | Test interviewer opens the profile; tries a save | Sees the writeup, no Edit; save refused, `refused` event | End-to-end and negative test |
| E03-REQ-04 | Two changed saves, then one unchanged | Two `writeup_updated` history entries; the unchanged save adds none | Integration test |
| E03-REQ-05 | Save with base version 1 after another save made version 2 | Refused, code `conflict`, newer texts returned; nothing written | Integration and end-to-end test |
| E03-REQ-07, Empty writeup | 10,001 characters; all four empty on first save | Refused with field messages | Integration test |
| E03-REQ-52 | Admin saves | Allowed | Integration test |
| Audit names | Any save | `writeup.updated` with ids and version; no text | Integration test |
| E03-REQ-51 | Query paths as `hiring_app` | Pass under the app role | Integration test |
| Migration | `0011` on a database at `0010` | Adds `candidate_writeup` and seven history kinds | Migration test |

Verify: On the deployed preview, the hiring manager writes all four sections, a stale save from a second tab is refused with the newer text shown, the history lists the saves, and a test interviewer sees the writeup with no Edit button.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/epic-committee-review-and-decisions.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, section Journeys and flows (E03-UJ-1)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md (AD-29, AD-30)
- design — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-profiles-and-notes/ux-epic-candidate-profiles-and-notes/EXPERIENCE.md (#notes-rating-and-history)
- design — docs/brand/DESIGN.md (App typography (staff app), Interactive states)

## Notes

- Decision: 2026-12-15 adopted verbatim from the epic PRD's slice map (S1). First because it is small, useful alone and carries the history kinds S2–S4 use.
- Decision: 2026-12-15 the hiring manager chose four sections and hiring manager/admin authorship (Q1, Q2); AI drafting is story 3.2.
- Decision: 2026-12-15 the writeup card sits at the top of the profile's right column, above Notes.
- Decision: 2026-12-15 one row per application with an integer version (AD-29); the stale-save check compares the version the editor opened with the stored one.
- Decision: 2026-12-15 quick review pass (low-risk story; BMad HQ).
