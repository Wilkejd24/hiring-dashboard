---
id: 6
type: story
title: "Applicant page and link hardening"
parent: epic-application-and-candidate-steps
covers: [E04-REQ-13, E04-REQ-16, E04-REQ-17, E04-REQ-18, E04-REQ-20, E04-REQ-38, E04-REQ-40]
okrs: []
invariants: [INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/epic-application-and-candidate-steps-retrospective.md, docs/decisions/adr-applicant-links-coexist-until-a-newer-one-is-opened.md, docs/brand/DESIGN.md]
after: [5]
refined: true
hitl: false
risk: high
---

# Applicant page and link hardening

## Description

Action item A1 of the [Epic 4 retrospective](../epic-application-and-candidate-steps-retrospective.md), ordered by BMad HQ to be built at once (2026-12-15). Fixes seam findings F-R1, F-R2, F-R3, F-R4, F-R6 and adds the reusing-side tests (F-R10). The hiring manager merges the PR (it changes the applicant's own page).

## Requirements

- **E04-REQ-20 (F-R1):** The applicant page shall list only documents the applicant sent (form or step uploads, `uploaded_by` null); documents staff uploaded never appear.
- **E04-REQ-18 (F-R2):** WHEN an applicant opens a link, the hiring dashboard shall end only the application's links issued before it; a link issued after it shall keep working. (ADR: applicant links coexist.)
- **E04-REQ-13 (F-R3):** IF a submission is refused or fails after validation (storage failure, a changed form, a role that stopped taking applications), THEN the hiring dashboard shall not count it against the email-and-role or address limits.
- **E04-REQ-16 (F-R4):** IF the acknowledgment cannot be sent because the app's public address is not set, THEN the hiring dashboard shall record `acknowledgment.queue_failed` and a `message_failed` history entry, as for any other queue failure.
- **E04-REQ-38, 40 (F-R6):** Cleanup of step result files logs under the step's own event name, with no applicant data.
- **F-R5 (accepted):** the README states that a staff correction stays current when an applicant's resubmitted assessments step leaves that assessment out.

## Verification

| Case | Input | Expected | Check |
|---|---|---|---|
| F-R1 | Application with an applicant resume, a step result file and a staff-uploaded "Interview notes.pdf" | `/my` lists the resume and result file only | Integration + e2e |
| F-R2 | Links L1 (older) and L2 (newer) issued; open L1, then L2 still opens; open L2, then L1 is refused `replaced` | as stated | Integration |
| F-R2 | Forwarded old link opened after the applicant opened the newest | newest still works | Integration |
| F-R3 | Storage fails twice, then a valid submission; `form_changed` twice, then valid | the valid one is saved | Integration |
| F-R4 | `BETTER_AUTH_URL` unset, apply | application saved; `acknowledgment.queue_failed` and `message_failed` recorded | Integration |
| F-R6 | Step upload where cleanup fails | log event is the step's, no applicant data | Integration |
