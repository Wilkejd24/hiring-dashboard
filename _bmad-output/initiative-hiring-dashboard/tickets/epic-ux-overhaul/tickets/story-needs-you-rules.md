---
id: 5
type: story
title: "Needs-you rules"
parent: epic-ux-overhaul
covers: [E07-REQ-59, E07-REQ-60, E07-REQ-61, E07-REQ-62, E07-REQ-63, E07-REQ-64, E07-REQ-65, E07-REQ-66, E07-REQ-67, E07-REQ-68]
okrs: [OKR-2]
invariants: [INV-5, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: [1]
refined: true
hitl: false
risk: high
---

# Needs-you rules

## Description

One read-only rule set says which candidates need the hiring manager and why, and the role list shows it as a column and a filter.

**Lane:** Lane B — lists, home and role page. **Data:** no data change (no migration, no new table or column).
**Screens:** Role page candidate list.
**Source:** UX overhaul review — Finding 1; §5.2; slice 5; D2.

## Requirements

- **E07-REQ-59 — New:** The hiring dashboard shall mark an open application New when it is in its first stage with no rating and no note.
- **E07-REQ-60 — No reply:** The hiring dashboard shall mark an open application No reply when its 14-day no-contact flag is on.
- **E07-REQ-61 — Step returned:** The hiring dashboard shall mark Step returned when a candidate step was completed after the application's newest history entry by a staff user.
- **E07-REQ-62 — Vote waiting:** The hiring dashboard shall mark Next step waiting when the current committee vote is Recommended before the offered stage, or the consistory vote is Approved without an outcome.
- **E07-REQ-63 (OKR-2) — Not told:** The hiring dashboard shall mark Not told when an application needs a decision message by the rule of E05-REQ-32.
- **E07-REQ-64 — Check pending:** On a works-with-minors role, the hiring dashboard shall mark Background check pending in the last two stages while the check is not Cleared.
- **E07-REQ-65 — Archived left out:** The hiring dashboard shall give archived applications no reasons.
- **E07-REQ-66 — No ranking:** The hiring dashboard shall never use the rating to order or choose Needs-you rows.
- **E07-REQ-67 — Access:** The hiring dashboard shall read reasons only through the data access layer, recording access events with ids, enums and counts only.
- **E07-REQ-68 — Role list:** The role page shall show a Needs you column with each reason as a chip, and a "Needs you (N)" filter.

## Invariants & Boundaries

- Binding invariants: `INV-5`, `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `src/hiring/needs-you.ts (new, pure rules)`
- `src/access/needs-you.ts (new)`
- `src/access/roles.ts (reasons on the role page)`
- `app/(staff)/roles/[roleId]/page.tsx (column and filter)`
- `tests/integration/needs-you.test.ts (new)`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| Each reason | Seeded case per reason | Exactly that reason | Integration |
| E07-REQ-65 | Archived New candidate | No reason | Integration |
| E07-REQ-66 | Two New candidates, ratings differ | Order by added date, not rating | Integration |
| E07-REQ-68 | Pick Needs you (N) | Only flagged candidates | e2e |

Verify: On the preview, open a role on a laptop in Safari and on an iPhone: the Needs you chips show for the candidates you expect (new, overdue, returned step, vote waiting), and the Needs you filter shows only them.

### Safari and iPhone check (person, on the preview)

On the preview, open a role on a laptop in Safari and on an iPhone: the Needs you chips show for the candidates you expect (new, overdue, returned step, vote waiting), and the Needs you filter shows only them.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 1; §5.2; slice 5; D2)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Assumption: "newest history entry by a staff user" uses `application_history` actor rows; a builder who finds no reliable actor field records a Source conflict and uses the newest staff-authored row it can identify.
- Must not change: the 14-day rule itself (E05, INV-5).
