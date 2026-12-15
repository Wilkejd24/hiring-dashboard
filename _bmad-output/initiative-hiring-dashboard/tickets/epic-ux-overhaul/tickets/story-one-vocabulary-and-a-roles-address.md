---
id: 1
type: story
title: "One vocabulary and a /roles address"
parent: epic-ux-overhaul
covers: [E07-REQ-01, E07-REQ-02, E07-REQ-03, E07-REQ-04, E07-REQ-05, E07-REQ-06, E07-REQ-07, E07-REQ-08]
okrs: []
invariants: [INV-4, INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html, docs/brand/DESIGN.md]
after: []
refined: true
hitl: false
risk: low
---

# One vocabulary and a /roles address

## Description

Every staff and applicant page uses one set of words for the same signals, and the Roles list gets its own address so later stories can change the home page safely.

**Lane:** Lane 0 — serial, first. **Data:** no data change (no migration, no new table or column).
**Screens:** Roles home, role page (Candidates), candidate profile header, Templates, Records, Search, job page and /my.
**Source:** UX overhaul review — Finding 10; §1.6; slice 1.

## Requirements

- **E07-REQ-01 — Waiting wording:** Wherever the 14-day no-contact flag shows, the hiring dashboard shall word it "No reply in N days"; the Roles home count shall read "N with no reply in 14+ days".
- **E07-REQ-02 — Source column:** The role page's Source column shall show the application's source text, and the candidate list shall not show the origin badge.
- **E07-REQ-03 — Step progress:** The role page's Steps column shall show completed steps as "N of M done" and, when any step is sent but not done, "· K sent".
- **E07-REQ-04 — Page eyebrows:** The hiring dashboard shall show no page eyebrow other than a breadcrumb on staff pages; "Staff home", "Hiring manager" and "Messages" eyebrows shall be removed.
- **E07-REQ-05 — Committee link wording:** The hiring dashboard shall label share links "Committee link" in staff page headings, chips and buttons; routes, events and data keep their names.
- **E07-REQ-06 — Roles address:** WHEN a staff user opens /roles, the hiring dashboard shall show the Roles list that / shows today, with the same permissions and audit event.
- **E07-REQ-07 — Roles links:** Every "Roles" breadcrumb and the Roles navigation link shall point to /roles.
- **E07-REQ-08 — Applicant step names:** The job page and the applicant page shall show each candidate step's title without a "(Questionnaire)", "(Intro video)" or "(Assessments)" suffix.

## Invariants & Boundaries

- Binding invariants: `INV-4`, `INV-9`
- Must not change: the access log, append-only votes, never-deleted notes, legal holds and purge, and every permission in `src/identity/permissions.ts`.
- Must not change: the "Never" list — no scoring, no AI ranking; the rating never orders or filters work.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action).

### Files this story owns

- `app/(staff)/roles/badges.tsx`
- `app/(staff)/page.tsx`
- `app/(staff)/roles/page.tsx (new)`
- `app/(staff)/roles/[roleId]/page.tsx`
- `app/(staff)/roles/[roleId]/role-header.tsx`
- `app/(staff)/roles/[roleId]/applications/[applicationId]/page.tsx (breadcrumb, chip label and wording only)`
- `app/(staff)/templates/page.tsx`
- `app/(staff)/records/page.tsx`
- `app/(staff)/search/page.tsx`
- `app/(apply)/jobs/[roleId]/page.tsx`
- `app/(apply)/my/page.tsx`
- `tests/e2e/* that assert the changed words`

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-01 | Role with a candidate not contacted for 20 days | List chip reads "No reply in 20 days"; home reads "1 with no reply in 14+ days" | e2e |
| E07-REQ-02 | Candidate with source "Church website" | Source column shows "Church website"; no "Added" badge in the list | e2e |
| E07-REQ-06 | Open /roles as an interviewer | Roles list; `role.viewed` events unchanged | e2e |
| E07-REQ-08 | Job page of a role with a questionnaire titled "Ministry questionnaire" | "Ministry questionnaire" with no suffix | e2e |

Verify: On the preview in iPhone Safari, open /roles from the Roles link and from a role's breadcrumb; both land on the Roles list. On a role with an overdue candidate, the chip reads "No reply in N days" and fits on one line at phone width. On the job page the step names show without the kind in brackets.

### Safari and iPhone check (person, on the preview)

On the preview in iPhone Safari, open /roles from the Roles link and from a role's breadcrumb; both land on the Roles list. On a role with an overdue candidate, the chip reads "No reply in N days" and fits on one line at phone width. On the job page the step names show without the kind in brackets.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (Finding 10; §1.6; slice 1)
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/wireframes.html
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 — runs alone before the three lanes start, because it touches files every lane owns (Sofia, for BMad HQ's parallel build).
- Must not change: the acknowledgment email text (`src/access/acknowledgment.ts`); its exact wording is tested and was approved in Epic 4.
