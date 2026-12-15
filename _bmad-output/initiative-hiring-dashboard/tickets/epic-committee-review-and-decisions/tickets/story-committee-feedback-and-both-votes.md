---
id: 4
type: story
title: "Committee feedback and both votes"
parent: epic-committee-review-and-decisions
covers: [E03-REQ-37, E03-REQ-38, E03-REQ-39, E03-REQ-40, E03-REQ-41, E03-REQ-42, E03-REQ-43, E03-REQ-44, E03-REQ-45, E03-REQ-46, E03-REQ-47, E03-REQ-48, E03-REQ-49, E03-REQ-50, E03-REQ-51, E03-REQ-52, E03-REQ-53]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Committee feedback and both votes

## Description

On the candidate profile, the hiring manager records what the personnel committee said (date, who it came from, text) and records the committee vote and the consistory vote with their dates. A recorded vote offers the matching next step (move to "Consistory vote", record the hire, or decline) without doing it. Votes show on the profile and the role's candidate list. Feedback is staff-only and never appears on a share link.

## Requirements

- **E03-REQ-37 — Record feedback:** WHEN the hiring manager records committee feedback with a date, a source and a text, the hiring dashboard shall save it with the application.
- **E03-REQ-38 — Staff only:** The hiring dashboard shall show committee feedback on the profile to users who may view the application, and never on a share link.
- **E03-REQ-39 — Feedback limits:** IF the feedback text is empty or over 5,000 characters, or the source over 120, THEN the hiring dashboard shall refuse it.
- **E03-REQ-40 — Feedback date:** IF a feedback date is later than today in the church's time zone, THEN the hiring dashboard shall refuse it.
- **E03-REQ-41 — Correct feedback:** WHEN the hiring manager edits a committee feedback entry, the hiring dashboard shall add a history entry with the user and time.
- **E03-REQ-42 — Committee vote:** WHEN the hiring manager records a committee vote with an outcome and a date, the hiring dashboard shall save it as Recommended or Declined.
- **E03-REQ-43 — Consistory vote:** WHEN the hiring manager records a consistory vote with an outcome and a date, the hiring dashboard shall save it as Approved or Declined.
- **E03-REQ-44 — Consistory after committee:** IF an application has no current Recommended committee vote, THEN the hiring dashboard shall refuse a consistory vote.
- **E03-REQ-45 — Correct a vote:** WHEN the hiring manager corrects a recorded vote with a reason, the hiring dashboard shall keep the earlier entry in the history.
- **E03-REQ-46 — Vote date:** IF a vote date is later than today in the church's time zone, THEN the hiring dashboard shall refuse the vote.
- **E03-REQ-47 — Offer the next step:** WHEN the hiring manager records a vote, the hiring dashboard shall offer the matching Epic 2 action without performing it.
- **E03-REQ-48 — Votes shown:** The hiring dashboard shall show each application's current votes, with outcome and date, on the profile and the candidate list.
- **E03-REQ-49 — Votes on ended applications:** IF the hiring manager records a vote on a Declined or Withdrew application, THEN the hiring dashboard shall refuse the vote.
- **E03-REQ-50 — Vote note:** The hiring dashboard shall accept an optional vote note of at most 2,000 characters.
- **E03-REQ-51, E03-REQ-52, E03-REQ-53:** through the data access layer; admins as hiring manager; interviewers read feedback and votes, and any change they try is refused and recorded.
- **Permissions:** new `committee_feedback.manage` and `vote.record`, held by hiring manager and admin.
- **Audit names:** `committee_feedback.recorded`, `committee_feedback.updated`, `vote.recorded`, `vote.corrected` — ids, enums and dates only.
- **Committee correction with a consistory vote:** IF the hiring manager corrects a Recommended committee vote to Declined while a consistory vote exists, THEN the hiring dashboard shall refuse it and say to correct the consistory vote first.

## Invariants & Boundaries

- Binding invariant: `INV-9` (Every access recorded)
- Must not change: Epic 2's move, decline and hire actions (offered, never called by a vote); share links (3.3) never show feedback or votes.
- Must not change: no scores (parent Never); no committee member input in the app.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E03-REQ-37, E03-REQ-38 | HM records feedback Dec 18, "Personnel committee chair", text | Feedback card on the profile lists it; interviewer sees it; not on any share link | Integration and end-to-end test |
| E03-REQ-39, E03-REQ-40 | empty text; 5,001 chars; 121-char source; tomorrow's date | Each refused with a field message | Integration test |
| E03-REQ-41 | HM edits an entry | Saved; history "edited committee feedback" | Integration test |
| E03-REQ-42, E03-REQ-48 | Committee vote Recommended, Dec 18 | Profile and list show "Committee: Recommended · Dec 18" | End-to-end test |
| E03-REQ-43, E03-REQ-44 | Consistory vote before any committee vote; after Recommended | First refused; second saved, shown | Integration test |
| E03-REQ-45 | Correct the committee vote date with a reason | Newest row current; history keeps both | Integration test |
| E03-REQ-46 | Vote dated tomorrow (church time zone) | Refused | Integration test |
| E03-REQ-47 | After Recommended | Offer "Move to Consistory vote" opens the Epic 2 move dialog prefilled; nothing moves until confirmed | End-to-end test |
| E03-REQ-49 | Vote on a Declined application | Refused | Integration test |
| E03-REQ-50 | Note of 2,001 chars | Refused | Integration test |
| Committee correction | Committee → Declined while a consistory vote exists | Refused with message | Integration test |
| E03-REQ-53 | Interviewer records feedback or a vote | Refused and recorded | Negative test |
| Audit | Any save | ids, enums, dates only; no text, source or note | Integration test |

Verify: On the deployed preview, the hiring manager records feedback, then Recommended and Approved votes; a consistory vote before the committee vote and a future date are refused; a corrected vote keeps both entries in history; votes show on the list.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions/prd-epic-committee-review-and-decisions.md (E03-UJ-5, Decisions Q6, Q7)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions/arch-epic-committee-review-and-decisions.md (AD-29, AD-30, Votes flow)

## Notes

- Decision: 2026-12-15 adopted verbatim from the epic PRD's slice map (S4). Quick review.
- Decision: 2026-12-15 the offered next step reuses the profile's existing Move/Hire/Decline dialogs, opened prefilled.
