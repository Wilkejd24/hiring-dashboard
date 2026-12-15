---
id: 2
type: story
title: "Edit the message templates"
parent: epic-candidate-messages
covers: [E05-REQ-18, E05-REQ-19, E05-REQ-20, E05-REQ-21, E05-REQ-22, E05-REQ-23, E05-REQ-40]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md, _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: low
---

# Edit the message templates

## Description

The hiring manager creates, edits, retires and restores the shared message templates.

## Requirements

- **E05-REQ-18 — Edit templates:** The hiring dashboard shall let the hiring manager create and edit templates: name, kind, subject and body.
- **E05-REQ-19 — Retire, not delete:** The hiring dashboard shall let the hiring manager retire and restore a template, and offer no delete.
- **E05-REQ-20 — Retired templates:** The hiring dashboard shall offer only active templates when sending, and keep sent messages' text unchanged when a template changes.
- **E05-REQ-21 — Fill-ins listed:** The hiring dashboard shall list the allowed fill-ins beside the template editor.
- **E05-REQ-22 — Unknown fill-in:** IF a template holds a `{…}` that is not an allowed fill-in, THEN the hiring dashboard shall refuse the save and name it.
- **E05-REQ-23 — Unique names:** IF a template's name matches another template's name, THEN the hiring dashboard shall refuse the save.
- **E05-REQ-40 — Access and audit:** The hiring dashboard shall read and change messages, templates and logged contacts only through the data access layer, with audit details holding only ids, enum values and counts.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: Templates are never deleted (E05-REQ-19).
- Must not change: Editing a template never changes a sent message (E05-REQ-20).

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E05-REQ-18 | Create and edit a template | Saved; shows in Send message | Integration + e2e |
| E05-REQ-19, 20 | Retire then restore | Hidden then offered again; sent messages unchanged | Integration |
| E05-REQ-22 | Template with {nickname} | Refused naming {nickname} | Integration |
| E05-REQ-23 | Name 'next step' when 'Next step' exists | Refused | Integration |
| E05-REQ-40 | Interviewer edits | Refused and recorded | Integration |

Verify: On the deployed preview, the hiring manager edits 'Next step', adds a template, retires one, and sees only active templates in Send message; a template with {nickname} is refused.

## References

- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/prd-epic-candidate-messages/prd-epic-candidate-messages.md (Decisions, Journeys, Rules)
- architecture — _bmad-output/initiative-hiring-dashboard/tickets/epic-candidate-messages/arch-epic-candidate-messages/arch-epic-candidate-messages.md (AD-24..29)
- architecture — _bmad-output/initiative-hiring-dashboard/arch-spine-hiring-dashboard/arch-spine-hiring-dashboard.md (AD-4, AD-7)
- design — docs/brand/DESIGN.md

## Notes

- Decision: 2026-12-15 adopted from the epic PRD's slice map. HM-Q1..Q9 recommendations in force until the hiring manager answers (E05-OQ-1).
