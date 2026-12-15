---
type: epic
title: "Candidate messages"
parent: initiative-hiring-dashboard
covers: ["CAP-7"]
okrs: ["OKR-1", "OKR-2"]
invariants: ["INV-5", "INV-8", "INV-9"]
sources:
  - _bmad-output/initiative-hiring-dashboard/prd-hiring-dashboard/prd-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
companions:
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
  - _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md
  - _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
  - docs/brand/DESIGN.md
after: [epic-candidate-profiles-and-notes]
refined: true
risk: medium
---

# Candidate messages

## Description

The hiring manager sends updates and decisions from editable templates, and the app flags candidates with no contact for 14 days. Scope, decisions and edge cases are in the [epic PRD](prd-epic-candidate-messages/prd-epic-candidate-messages.md); design is in the [epic architecture](arch-epic-candidate-messages/arch-epic-candidate-messages.md) (AD-24..29), under spine AD-4, AD-7 and AD-10.

## Outcome

Every candidate hears from the church through the app, every message is on the record, and no open candidate goes 14 days without contact unnoticed.

## OKRs

- OKR-2 (Closed loop): measured by the decision readout at close (E05-REQ-33).
- OKR-1 (Acknowledged): E04 sends its acknowledgment through this epic's send-and-record.

## Invariants

- INV-5 (Nobody left hanging): E05-REQ-24..27.
- INV-8 (Applicant sees own only): a message goes only to its application's own person (E05-REQ-06).
- INV-9 (Every access recorded): E05-REQ-40.

## Requirements

E05-REQ-01 to E05-REQ-40, in the epic PRD's Requirements.

## Story Coverage Matrix

| Story | Items |
| --- | --- |
| 5.1 Send a message from the profile | E05-REQ-01..17, 40; INV-8, INV-9 |
| 5.2 Edit the message templates | E05-REQ-18..23, 40 |
| 5.3 Nobody left hanging | E05-REQ-24..31, 40; INV-5 |
| 5.4 Close the loop | E05-REQ-32..40; OKR-2 |

## Done when

- Every candidate in a closed hire got a decision message (readout shows n of n told).
- On the deployed preview, a message reaches the hiring manager's own inbox from a test profile and shows as Sent.
- Automated tests show interviewers refused every send, template edit and contact log, each refusal recorded.

## Boundaries

- Non-goal: automatic sending (D1); the acknowledgment's automation is E04's.
- Non-goal: inbound email; replies go to the sender's own inbox (AD-7).
- Non-goal: scope owned by sibling epics in the initiative's Epic map.

## References

- parent — _bmad-output/initiative-hiring-dashboard/initiative-hiring-dashboard.md, section Capabilities
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, section Capability map

## Notes

- Decision: 2026-12-15 refined headless by John (PRD), Winston (arch) and Sofia (stories) for BMad HQ. HM-Q1..Q9 decided by the hiring manager 2026-12-15: the recommended answers.
- Decision: 2026-12-15 migration order: 5.1 adds the first comms migration, 5.3 the second; each is renumbered after merging origin/main before its PR (Epics 3 and 4 build in parallel; retro A6).
- Person step P1: check or set the `EMAIL_FROM` Worker secret to `<name>@mail.ccconbell.com` (Resend domain verified 2026-12-08) before real candidates (D10).
