---
id: 3
type: story
title: "Nobody left hanging"
parent: epic-candidate-messages
covers: [E05-REQ-24, E05-REQ-25, E05-REQ-26, E05-REQ-27, E05-REQ-28, E05-REQ-29, E05-REQ-30, E05-REQ-31, E05-REQ-40]
okrs: []
invariants: [INV-5, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: medium
---

# Nobody left hanging

## Description

Open candidates with no contact for 14 days are flagged on the candidate list, the profile and the roles home; the hiring manager logs calls and outside emails to reset the clock.

## Requirements

- **E05-REQ-24 — Last contact:** The hiring dashboard shall take an application's last contact as the latest of: a Sent message, a logged contact, or the application's creation.
- **E05-REQ-25 — Flag:** WHILE an application has no outcome and its role is Open or On Hold, IF its last contact is 14 or more days ago, THEN the hiring dashboard shall flag it.
- **E05-REQ-26 — Flag on the list:** The hiring dashboard shall show the flag and the days since last contact on the role's candidate list and on the profile.
- **E05-REQ-27 — Count on the roles home:** The hiring dashboard shall show, on the roles home, the number of flagged applications for each Open or On Hold role.
- **E05-REQ-28 — Log contact:** The hiring dashboard shall let the hiring manager log a contact on an application with a date (today or earlier), a way (phone, email outside the app, in person, other) and a note of up to 1,000 characters.
- **E05-REQ-29 — Logged contacts shown:** The hiring dashboard shall show logged contacts with the messages on the profile and add a history entry for each.
- **E05-REQ-30 — Logged decision:** The hiring dashboard shall let the hiring manager mark a logged contact as the decision.
- **E05-REQ-31 — Failed doesn't count:** The hiring dashboard shall not count a Failed or Sending message as contact.
- **E05-REQ-40 — Access and audit:** The hiring dashboard shall read and change messages, templates and logged contacts only through the data access layer, with audit details holding only ids, enum values and counts.

## Invariants & Boundaries

- Binding invariants: `INV-5`, `INV-9`
- Must not change: No stored flag and no scheduled job (AD-28).
- Must not change: Logged contact notes never appear in audit details.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-24, 25 | Open application created 15 days ago, no messages | Flagged, '15 days' | Integration |
| E05-REQ-31 | Only a Failed message 2 days ago | Still flagged | Integration |
| E05-REQ-25 | Declined application; Draft or Closed role | Not flagged | Integration |
| E05-REQ-26, 27 | Open role list and roles home | Flag, days and count shown | e2e |
| E05-REQ-28, 29 | Log a phone call today | Flag clears; contact on profile; history entry | Integration + e2e |
| E05-REQ-28 | Contact dated tomorrow | Refused | Integration |
| E05-REQ-40 | Interviewer logs contact | Refused and recorded | Integration |

Verify: On the deployed preview, a test candidate imported with no outcome into an open role and back-dated 15 days by a test-data step shows the flag and days; logging a phone call clears it; the roles home count drops.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md (Decisions, Journeys, Rules)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md (AD-24..29)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-7)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 adopted from the epic PRD's slice map. HM-Q1..Q9 recommendations in force until the hiring manager answers (E05-OQ-1).
