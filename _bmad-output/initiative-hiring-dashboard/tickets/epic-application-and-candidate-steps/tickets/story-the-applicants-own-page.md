---
id: 2
type: story
title: "The applicant's own page"
parent: epic-application-and-candidate-steps
covers: [E04-REQ-17, E04-REQ-18, E04-REQ-19, E04-REQ-20, E04-REQ-21, E04-REQ-38, E04-REQ-40]
okrs: []
invariants: [INV-3, INV-8, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: high
---

# The applicant's own page

## Description

Each application gets a personal link (AD-E4-2), emailed through Epic 5's comms (AD-E4-5; based on Epic 5's 5.1 branch if not yet on main). Opening it shows only that application's page: role, process, steps and their states. "Email me my link again" replaces the link. A repeat application (S1) now emails a fresh link. Personal-data surface: full review.

## Requirements

E04-REQ-17 to 21, 38, 40 (epic PRD). Builds the AD-E4-1 applicant gate and the `applicant_link` table.

## Invariants & Boundaries

- INV-8: every applicant query is scoped by the link's application; no id from the request.
- Tokens never stored, logged, audited or put in the `message` row.

## Verification

| Case | Input | Expected | Check |
|---|---|---|---|
| REQ-17, 20 | Open the link | Cookie set (HttpOnly, path /my), redirect to /my, page shows only own role and steps | Integration + e2e |
| REQ-18 | Replaced link; application declined 31 days ago | Refused, `applicant_link.refused` with rule, "link again" offered | Integration |
| REQ-19 | Link again with known and unknown email | Same answer; known gets a new link per live application; old one refused | Integration |
| INV-8 | Cookie for application A; tamper any request to reach B | Only A visible | Integration |
| REQ-21 | Response headers | `no-store`, noindex; no token in final URL | Integration |
| REQ-40 | Logs and audit rows | No token or email | Integration |
