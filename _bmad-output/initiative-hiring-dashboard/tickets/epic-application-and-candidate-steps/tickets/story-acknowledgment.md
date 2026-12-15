---
id: 5
type: story
title: "Acknowledgment"
parent: epic-application-and-candidate-steps
covers: [E04-REQ-15, E04-REQ-16, E04-REQ-38, E04-REQ-40]
okrs: [OKR-1]
invariants: [INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [4]
refined: true
hitl: false
risk: medium
---

# Acknowledgment

## Description

Every application (and a repeat application) gets an acknowledgment within a minute: role, what happens next, the personal link, replies to the hiring manager. Sent and recorded through Epic 5's `src/comms` (AD-7, AD-E4-5); based on Epic 5's story 5.1 branch if it is not yet on main. Moved out of 4.1 by BMad HQ's ruling of 2026-12-15.

## Requirements

E04-REQ-15, 16, 38, 40 (epic PRD).

## Verification

| Case | Input | Expected | Check |
|---|---|---|---|
| REQ-15 | Apply | Message recorded and sent within the request's after-response step; holds a working personal link | Integration + e2e |
| REQ-15 repeat | Apply again, same role | Acknowledgment with a fresh link; nothing else new | Integration |
| REQ-16 | Email transport fails through all retries | Message Failed; shown on the profile | Integration |
| REQ-40 | Logs and stored message | No token in logs; stored body masks the link | Integration |
