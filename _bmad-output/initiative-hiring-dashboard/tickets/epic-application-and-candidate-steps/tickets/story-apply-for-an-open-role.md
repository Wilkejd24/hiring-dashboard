---
id: 1
type: story
title: "Apply for an open role"
parent: epic-application-and-candidate-steps
covers: [E04-REQ-01, E04-REQ-02, E04-REQ-03, E04-REQ-04, E04-REQ-05, E04-REQ-06, E04-REQ-07, E04-REQ-08, E04-REQ-09, E04-REQ-10, E04-REQ-11, E04-REQ-12, E04-REQ-13, E04-REQ-14, E04-REQ-15, E04-REQ-16, E04-REQ-38, E04-REQ-39, E04-REQ-40]
okrs: [OKR-1, OKR-3]
invariants: [INV-3, INV-4, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps/arch-epic-application-and-candidate-steps.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, docs/brand/DESIGN.md]
after: []
refined: true
hitl: true
risk: high
---

# Apply for an open role

## Description

A candidate finds an Open role on `/jobs`, applies on a phone with a resume, and gets an acknowledgment within a minute. The hiring manager writes each role's public description and turns online applications on, then sees Applied candidates with their resumes. Public, unauthenticated surface: full review with the threat model in the arch-epic.

## Requirements

All text in the [epic PRD](../prd-epic-application-and-candidate-steps/prd-epic-application-and-candidate-steps.md). Covers E04-REQ-01 to 16 and 38 to 40, with these story limits:

- E04-REQ-04: S1 shows the fixed hiring process (apply → review → interviews → personnel committee → consistory); S3 adds the role's steps.
- E04-REQ-15: the acknowledgment has no personal link yet (S2 adds it).
- Builds the AD-E4-1 public gate, AD-E4-3 intake, AD-E4-4 abuse controls, AD-E4-5 messages (minimal `message` table unless Epic 5 has merged one), AD-E4-8 public pages, and the S1 migration (role columns, history kinds, `message`, `intake_attempt`).

## Invariants & Boundaries

- INV-3: only `/jobs` pages indexable; everything else unchanged (noindex).
- INV-9: every intake, refusal and message recorded; details ids, enums, counts only.
- Must not change: Epic 2's add, import and upload behaviour; staff pages.

## Verification

| Case | Input | Expected | Check |
|---|---|---|---|
| REQ-01, 02, 03 | Role Open + online on; another Open + off; one On hold | Only the first listed; the others' apply pages show "not taking applications" | Integration + e2e |
| REQ-05, 06, 08 | Valid form with PDF resume | Person, Applied application in first stage, resume document, history `applied`, event `application.applied` | Integration |
| REQ-06 | 11 MB resume; a PNG renamed .pdf | Refused, file named, nothing stored | Integration |
| REQ-09 | Email of an existing person, different name | Linked to that person; person's name unchanged | Integration |
| REQ-10, 11 | Same email, same role again | Nothing new; same confirmation; `application.apply_repeated` | Integration |
| REQ-12 | Honeypot filled; Turnstile fake fails | Nothing saved; `intake.refused` | Integration |
| REQ-13 | 11th apply from one address in an hour | Nothing saved; same confirmation | Integration |
| CSRF | Cross-origin POST | 403, nothing saved | Integration |
| REQ-15, 16 | Apply; then apply with email transport failing | Message sent and captured; failed message shown on profile after retries | Integration + e2e |
| REQ-14 | Phone viewport 360 px | No horizontal scroll; targets ≥ 44 px | e2e (Chromium) + Safari check |
| REQ-39 | Interviewer edits public fields | Refused and recorded | Integration |
| REQ-40 | Grep logs in tests | No email, name or file name in log lines | Integration |
