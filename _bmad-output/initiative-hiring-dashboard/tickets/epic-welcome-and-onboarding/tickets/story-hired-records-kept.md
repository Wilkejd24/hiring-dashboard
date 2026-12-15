---
id: 2
type: story
title: "Hired records kept"
parent: epic-welcome-and-onboarding
covers: [E08-REQ-10, E08-REQ-11, E08-REQ-12, E08-REQ-13, E08-REQ-54]
okrs: []
invariants: [INV-6, INV-7, INV-9]
context: [docs/brand/DESIGN.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md]
after: ["epic-ux-overhaul"]
refined: true
hitl: false
risk: high
---

# Hired records kept

## Description

A Hired application leaves the applicant purge, with a clear "Kept: hired" label, until the church's employment lawyer answers.

**Lane:** R. **Size:** S. **Data:** No. **Personal data:** No new data; keeps existing applicant data of hires longer.
**Screens:** Records page (Settings → Records), profile records section.

## Requirements

- **E08-REQ-10 — Exempt from purge:** The hiring dashboard shall give a Hired application no purge date. Its documents, notes, messages, votes, steps and onboarding shall be kept, while the exemption stands (D3).
- **E08-REQ-11 — Says why:** WHERE a retention date would show for a Hired application, the hiring dashboard shall show "Kept: hired (pending the employment lawyer)" instead.
- **E08-REQ-12 — One setting:** The exemption shall be one named setting in `src/hiring/retention.ts`, next to `RETENTION_PERIOD`, so that the lawyer's answer changes one place.
- **E08-REQ-13 — Others unchanged:** The hiring dashboard shall keep every other application's retention clock, purge and legal-hold behaviour unchanged.
- **E08-REQ-54 — Access layer:** Every read and write in this epic shall go through the data access layer and record access events with ids, enums and counts only (INV-9).

## Invariants & Boundaries

- Binding invariants: `INV-6`, `INV-7`, `INV-9`
- Must not change: the access log stays append-only; votes stay append-only; notes are never deleted; legal holds work as before.
- Must not change: the "Never" list — no scoring, no AI ranking, no automatic rejection, and no message sent because of a stage change.
- Type and colour follow the staff-app and applicant rules in `docs/brand/DESIGN.md`.
- A migration takes the next free number at merge time; a parallel lane that merged first means renumbering before merge.

### Files this story owns

- `src/hiring/retention.ts (exemption setting and clock)`
- `src/hiring/purge.ts (only if the clock change needs it)`
- `app/(staff)/settings/records/** (label)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/records-card.tsx (label)`
- `tests/integration/retention.test.ts and purge tests`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E08-REQ-10 | Hired application, role Filled 2 years ago | No purge date; purge run leaves it and its documents | Integration |
| E08-REQ-11 | Open its records section | "Kept: hired (pending the employment lawyer)" | e2e |
| E08-REQ-13 | Declined application, same role | Purge date as before | Integration |

Verify: On the preview, open Settings → Records: hired candidates show "Kept: hired (pending the employment lawyer)" and no purge date; declined ones still show theirs.

### Safari and iPhone check (person, on the preview)

On the preview, open Settings → Records: hired candidates show "Kept: hired (pending the employment lawyer)" and no purge date; declined ones still show theirs.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/epic-welcome-and-onboarding.md, section Requirements
- prd — _bmad-output/initiative-hiring-dashboard/tickets/epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding/prd-epic-welcome-and-onboarding.md, sections Requirements, Data and Rules
- research — _bmad-output/research-bamboohr-structure/research-bamboohr-structure.md, sections Recommendations A and B
- design — docs/brand/DESIGN.md, App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 (hiring manager): exempt until the lawyer answers OQ-4.
- Decision: 2026-12-15 (hiring manager, 2026-12-15, accepted as recommended): E08-OQ-8 — the whole Hired record is exempt (D17).
