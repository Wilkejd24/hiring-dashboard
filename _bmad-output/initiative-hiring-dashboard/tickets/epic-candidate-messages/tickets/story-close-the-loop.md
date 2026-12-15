---
id: 4
type: story
title: "Close the loop"
parent: epic-candidate-messages
covers: [E05-REQ-32, E05-REQ-33, E05-REQ-34, E05-REQ-35, E05-REQ-36, E05-REQ-37, E05-REQ-38, E05-REQ-39, E05-REQ-40]
okrs: [OKR-2]
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, docs/brand/DESIGN.md]
after: [1, 3]
refined: true
hitl: false
risk: high
---

# Close the loop

## Description

After a role is Filled or Closed, the role page shows how many decided candidates were told and sends one decision template to everyone still waiting; declining or hiring offers a decision message next.

## Requirements

- **E05-REQ-32 — Who needs a decision:** The hiring dashboard shall treat an application as needing a decision message when its outcome is Declined or Hired and it has no Sent decision message and no logged decision.
- **E05-REQ-33 — Readout:** WHEN a role is Filled or Closed, the hiring dashboard shall show on the role page how many decided applications were told and how many were told within 5 business days of the decision.
- **E05-REQ-34 — Send to many:** The hiring dashboard shall let the hiring manager send one decision template to every application in a role that needs a decision message, from one screen.
- **E05-REQ-35 — Each listed:** The hiring dashboard shall list each recipient with a tick, and fill each message's fill-ins for that recipient.
- **E05-REQ-36 — Shared edit:** The hiring dashboard shall let the hiring manager edit the subject and body once for all recipients before sending.
- **E05-REQ-37 — Per-recipient result:** WHEN the batch is sent, the hiring dashboard shall show each recipient's result: Sent, Failed or skipped with the cause.
- **E05-REQ-38 — Prompt on decline:** WHEN the hiring manager declines or hires a candidate who has an email address, the hiring dashboard shall offer to send a decision message next.
- **E05-REQ-39 — No double send:** IF an application already has a Sent decision message, THEN the hiring dashboard shall leave it out of a batch.
- **E05-REQ-40 — Access and audit:** The hiring dashboard shall read and change messages, templates and logged contacts only through the data access layer, with audit details holding only ids, enum values and counts.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: Each recipient still gets their own row and their own fill-ins (E05-REQ-35).
- Must not change: An application with a Sent decision is never sent another by the batch (E05-REQ-39).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-32, 33 | Filled role: 3 declined, 1 hired, 1 withdrew; 1 told by logged decision | '1 of 4 told'; withdrew left out | Integration |
| E05-REQ-33, AD-29 | Decided Friday, told next Friday | Within 5 business days | Unit |
| E05-REQ-34..37 | Send batch to 3, one with no email, one adapter failure | 1 Sent, 1 Failed, 1 skipped 'No email address' | Integration |
| E05-REQ-39 | Re-run batch | Already-told left out | Integration |
| E05-REQ-38 | Decline a candidate with email | Offered decision message next | e2e |
| E05-REQ-40 | Interviewer sends batch | Refused and recorded | Integration |

Verify: On the deployed preview, the hiring manager closes a test role with 3 open candidates, sees 'Decision messages: 0 of 3 told', sends the batch, and sees each result and the readout update.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md (Decisions, Journeys, Rules)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md (AD-24..29)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-7)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 adopted from the epic PRD's slice map. HM-Q1..Q9 recommendations in force until the hiring manager answers (E05-OQ-1).
