---
id: 16
type: story
title: "One Settings page"
parent: epic-ux-overhaul
covers: [E07-REQ-100, E07-REQ-101, E07-REQ-102, E07-REQ-103, E07-REQ-104]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [3]
refined: true
hitl: false
risk: medium
---

# One Settings page

## Description

Templates, Records, Users and the Access log move off the top navigation into one Settings page with tabs, as the hiring manager decided.

**Lane:** Lane C — header, settings, applicant pages, records. **Data:** no data change (no migration, no new table or column).
**Screens:** Settings (new), Templates, Records, Users, Access log, header navigation.
**Source:** UX overhaul review — Finding 10; §5.5; slice 16; D0.

## Requirements

- **E07-REQ-100 — Nav:** The header shall show one Settings item to users allowed at least one settings tab, and no Templates, Records, Users or Access log items.
- **E07-REQ-101 — Tabs:** Settings shall show the tabs Message templates, Records and holds, Users and Access log, each only with its permission.
- **E07-REQ-102 — Old addresses:** WHEN a user opens /templates, /records, /users or /access-log, the hiring dashboard shall redirect to the matching Settings tab.
- **E07-REQ-103 — Access log pages:** The Access log tab shall show 50 events per page, grouped by day, keeping its filters.
- **E07-REQ-104 — Interviewers:** The header shall show no Settings item to interviewers.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/layout.tsx`
- `app/(staff)/settings/layout.tsx (new)`
- `app/(staff)/settings/templates/*`
- `app/(staff)/settings/records/*`
- `app/(staff)/settings/users/*`
- `app/(staff)/settings/access-log/*`
- `app/(staff)/templates/, records/, users/, access-log/ (redirects)`
- `tests/e2e/templates.spec.ts, records.spec.ts, users.spec.ts, safeguards.spec.ts`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-102 | Open /records | Lands on Settings › Records and holds | e2e |
| E07-REQ-103 | 210 events | Page 1 shows 50, grouped by day | e2e |
| E07-REQ-104 | Interviewer header | No Settings | e2e |

Verify: On iPhone Safari, open Settings from the menu: the tabs scroll sideways if needed and each page opens. On a laptop, an old bookmark to /records lands on Records and holds.

### Safari and iPhone check (person, on the preview)

On iPhone Safari, open Settings from the menu: the tabs scroll sideways if needed and each page opens. On a laptop, an old bookmark to /records lands on Records and holds.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 10; §5.5; slice 16; D0)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Must not change: the access log is still append-only and every view of it is recorded (INV-9).
