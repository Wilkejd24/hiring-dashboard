---
id: 17
type: story
title: "Apply on iPhone in fewer scrolls"
parent: epic-ux-overhaul
covers: [E07-REQ-108, E07-REQ-109, E07-REQ-110, E07-REQ-111, E07-REQ-112]
okrs: [OKR-1]
invariants: [INV-4, INV-8]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: low
---

# Apply on iPhone in fewer scrolls

## Description

On a phone the apply form comes right after the job description, with a sticky Apply button, while the hiring process stays on the page before Submit.

**Lane:** Lane C — header, settings, applicant pages, records. **Data:** no data change (no migration, no new table or column).
**Screens:** Job page with apply form; applicant page /my.
**Source:** UX overhaul review — §2.10, §5.6, wireframe 5; slice 17.

## Requirements

- **E07-REQ-108 (OKR-1) — Sticky Apply:** Below 760px, the job page shall show a fixed Apply button that scrolls to the form, hidden once the form is in view.
- **E07-REQ-109 — Order:** The job page shall show the description, a short How it works with a See all steps disclosure, then the form.
- **E07-REQ-110 — Process before submit:** The job page shall keep the full hiring process and the role's steps on the page before Submit, one tap away (INV-4).
- **E07-REQ-111 — Applied date:** The applicant page shall say "You applied <date>" under the role title.
- **E07-REQ-112 — Process collapsed:** The applicant page shall collapse The hiring process by default, with Show.

## Invariants & Boundaries

- Binding invariants: `INV-4`, `INV-8`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(apply)/jobs/[roleId]/page.tsx`
- `app/(apply)/jobs/[roleId]/apply-form.tsx`
- `app/(apply)/my/page.tsx`
- `tests/e2e/apply.spec.ts, steps.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-108 | 390×844, tap Apply | Form's first field in view | e2e |
| E07-REQ-110 | Job page DOM | Process and steps present before Submit | e2e |
| E07-REQ-111 | /my | "You applied Dec 15" | e2e |

Verify: On an iPhone in Safari, open a job: the Apply button floats at the bottom and jumps to the form; See all steps opens the full process. Apply with a resume from Files; the confirmation shows. Open the email's link; /my shows "You applied …" and the steps.

### Safari and iPhone check (person, on the preview)

On an iPhone in Safari, open a job: the Apply button floats at the bottom and jumps to the form; See all steps opens the full process. Apply with a resume from Files; the confirmation shows. Open the email's link; /my shows "You applied …" and the steps.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§2.10, §5.6, wireframe 5; slice 17)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Must not change: the form fields, the privacy notice, the honeypot and Turnstile, and the acknowledgment email.
