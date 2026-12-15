---
id: 9
type: story
title: "Profile in three sections"
parent: epic-ux-overhaul
covers: [E07-REQ-20, E07-REQ-21, E07-REQ-22, E07-REQ-23, E07-REQ-24, E07-REQ-25, E07-REQ-26, E07-REQ-113, E07-REQ-114]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [8]
refined: true
hitl: false
risk: medium
---

# Profile in three sections

## Description

The profile splits into Overview, Application and Activity, so the resume, answers and notes are on the first screen and the rest is one tap away.

**Lane:** Lane A — candidate profile. **Data:** no data change (no migration, no new table or column).
**Screens:** Candidate profile body (laptop and iPhone).
**Source:** UX overhaul review — Findings 2, 3; §5.4; slice 9.

## Requirements

- **E07-REQ-20 — Three tabs:** The profile shall show three tabs, Overview, Application and Activity, with Overview selected by default.
- **E07-REQ-21 — Tab in address:** WHEN a user picks a tab, the hiring dashboard shall keep it in the address (tab=) so reload and back return to it.
- **E07-REQ-22 — Overview:** The Overview tab shall show the first document with Open, the application and questionnaire answers, the latest three notes with Add note, the Writeup, Committee and Background check.
- **E07-REQ-23 — Application:** The Application tab shall show Details, Documents, one Steps and assessments card, and the application form answers.
- **E07-REQ-24 — Steps and assessments:** The Steps and assessments card shall show each step's status and send action, and under the assessments step its recorded results and Record result.
- **E07-REQ-25 — Activity:** The Activity tab shall show the profile's history with its entry count in the tab label.
- **E07-REQ-26 — Phone tabs:** Below 760px, the tab bar shall scroll sideways when it does not fit and keep the selected tab in view.
- **E07-REQ-113 — Two columns on a laptop:** At 1100px and wider, the Overview tab shall show two columns: the first document, answers and notes on the left, and a side panel on the right with contact details, applied date with days since, source and steps done.
- **E07-REQ-114 — PDF shown inline:** WHEN the first document is a PDF and the screen is 1100px or wider, the Overview shall show it inline in a frame at least 640px tall, with Open; other file types and narrower screens keep the Open link.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx (body)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/profile-tabs.tsx (new)`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/steps-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/assessments-card.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/documents-card.tsx`
- `tests/e2e/steps.spec.ts, documents.spec.ts, profile.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-22 | Open an Applied candidate with a resume and answers | Resume, answers and notes on Overview, no scrolling on a 1440×900 laptop | e2e |
| E07-REQ-24 | Candidate with a sent assessments step and one recorded DISC result | One card shows the step status and the DISC result | e2e |
| E07-REQ-21 | Pick Application, reload | Application still selected | e2e |
| E07-REQ-113 | 1440×900, candidate with a PDF resume | Side panel with contact, applied date, source, steps done | e2e |
| E07-REQ-114 | 1440×900, PDF resume vs a Word file | PDF in an inline frame; Word file shows Open only | e2e |

Verify: On iPhone Safari, open an Applied candidate: the resume and answers show without scrolling past the first screen. Switch to Application and Activity and back with taps; the back button returns to the previous tab. Open the resume from Overview; it opens in Safari's viewer and returning brings you back to Overview.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open an Applied candidate: the resume and answers show without scrolling past the first screen. Switch to Application and Activity and back with taps; the back button returns to the previous tab. Open the resume from Overview; it opens in Safari's viewer and returning brings you back to Overview.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Findings 2, 3; §5.4; slice 9)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Idea source: 2026-12-15 — BambooHR's candidate page (resume first, details in a side panel), shared by the hiring manager. The file route already serves PDFs inline with preview headers (`app/files/[token]/route.ts`), so no data change.

- Decision: 2026-12-15 — Assessment results move into the assessments step (review §6); the `assessment_result` rows and Record result dialog are unchanged.
