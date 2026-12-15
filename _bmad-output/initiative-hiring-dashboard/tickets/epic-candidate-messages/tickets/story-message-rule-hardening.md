---
id: 5
type: story
title: "Message-rule hardening"
parent: epic-candidate-messages
covers: [E05-REQ-41, E05-REQ-42, E05-REQ-43, E05-REQ-44, E05-REQ-45, E05-REQ-46, E05-REQ-47, E05-REQ-48, E05-REQ-49, E05-REQ-40]
okrs: [OKR-2]
invariants: [INV-5, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/epic-candidate-messages-retrospective.md, docs/brand/DESIGN.md]
after: [1, 2, 3, 4]
refined: true
hitl: false
risk: high
---

# Message-rule hardening

## Description

The Epic 5 retrospective (A1) found six places where Epic 5's stories, and Epics 4 and 6 using them, disagree. This story fixes them, and lets the person who logged a contact, or an admin, correct it (D12).

## Requirements

- **E05-REQ-41 — Applicant requests aren't contact:** The hiring dashboard shall not count a message of kind applicant link as contact.
- **E05-REQ-42 — Told for this decision:** The hiring dashboard shall count a decision message or logged decision as told only when it was recorded on or after the application's current decision.
- **E05-REQ-43 — No late decision retry:** IF a person retries a decision message after the application was told or its outcome changed, THEN the hiring dashboard shall refuse the retry.
- **E05-REQ-44 — Unconfirmed stays out of the batch:** IF a candidate has an unconfirmed decision message, THEN the hiring dashboard shall not send them a decision message from the batch and shall point to their profile.
- **E05-REQ-45 — No wrong default:** IF the outcome's default decision template is missing, THEN the hiring dashboard shall start the decision message with no template and an empty draft.
- **E05-REQ-46 — Imported decisions:** The hiring dashboard shall leave out of the decision readout and the batch every imported application decided before its import.
- **E05-REQ-47 — Correct a logged contact:** The hiring dashboard shall let the person who logged a contact, or an admin, correct its date or its decision tick with a reason of 1–1,000 characters.
- **E05-REQ-48 — Corrections kept:** WHEN a logged contact is corrected, the hiring dashboard shall add a history entry with the old value, the new value and the reason.
- **E05-REQ-49 — Others refused:** IF any other user tries to correct a logged contact, THEN the hiring dashboard shall refuse it and record the refusal.
- **E05-REQ-40 — Access and audit:** every new path goes through the data access layer; audit details hold ids, enums and counts only (never notes or reasons).

## Invariants & Boundaries

- Binding invariants: `INV-5`, `INV-9`
- Must not change: D11 (one batch per outcome, confirmed); story 6.10's retry rules; nothing sends without a person pressing Send.
- Must not change: a logged contact's note and way stay as logged (D12 covers the date and the decision tick only).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-41 | Open application idle 20 days; applicant asks for their link again (Sent applicant_link) | Still flagged, 20 days | Integration |
| E05-REQ-41 | Sent step_sent message yesterday | Not flagged | Integration |
| E05-REQ-42 | Declined, decision sent, reopened, then Hired | Readout counts the hire untold; batch Hired lists them; profile prompts | Integration + e2e |
| E05-REQ-42 | Logged decision ticked before the outcome, then Declined | Not told for that decision | Integration |
| E05-REQ-43 | Failed decision message; candidate then told by the batch; Try again | Refused with a reason; no Try again shown | Integration |
| E05-REQ-44 | Unconfirmed decision message (Sending ≥10 min) | Listed, can't be ticked, "Check their profile"; server refuses it | Integration + e2e |
| E05-REQ-45 | "Welcome aboard" retired; open Hired batch and after-hire prompt | No template selected, empty draft | Integration + e2e |
| E05-REQ-46 | Imported Declined application decided before the import, on a Filled role | Not in readout counts or batch | Integration |
| E05-REQ-47, 48 | Logger corrects date with a reason; admin flips the decision tick | Saved; History shows old → new and the reason; flag and readout use the new values | Integration + e2e |
| E05-REQ-49 | Another hiring manager (not the logger) corrects; interviewer corrects | Both refused and recorded | Integration |
| INV-9 | Any correction | Audit details hold ids and enums, never the reason or note | Integration |

Verify: On the deployed preview, the hiring manager declines, sends a decision, reopens and hires a test candidate with their own email: the role readout counts the hire as untold and the batch offers Welcome aboard; correcting a logged contact's date with a reason shows old and new values in History.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md (D11, D12, Requirements S5)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md (AD-25, AD-28, AD-29)
- retrospective — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/epic-candidate-messages-retrospective.md (F-R1..F-R6, A1)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 hiring manager (through BMad HQ): Epic 5 story 5.5, built now, with the contact correction; full review; the hiring manager merges the PR; include Safari checks.
- Decision: 2026-12-15 a migration (if any, e.g. a `contact_corrected` history kind) takes the next free number on main after merging origin/main, with a fresh journal `when` (CI guards journal order).
