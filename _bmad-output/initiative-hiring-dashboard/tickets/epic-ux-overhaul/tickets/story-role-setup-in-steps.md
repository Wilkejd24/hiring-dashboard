---
id: 21
type: story
title: "Role setup in steps"
parent: epic-ux-overhaul
covers: [E07-REQ-119, E07-REQ-120, E07-REQ-121, E07-REQ-122, E07-REQ-123, E07-REQ-124, E07-REQ-125, E07-REQ-126, E07-REQ-127, E07-REQ-128]
okrs: []
invariants: [INV-9]
context: [_bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md, docs/brand/DESIGN.md]
after: [17, 18, 20]
refined: true
hitl: false
risk: medium
---

# Role setup in steps

## Description

Setting up a role becomes five short steps with a review at the end, so a new role is finished in order and nothing is missed before it opens. Today the Setup tab is one long page with five separately saved cards, two Save buttons and a stage editor that saves on change (review §2.3).

**Lane:** Lane D — starts after lanes A, B and C are finished. **Data:** no data change (no migration, no new table or column). Done marks are worked out from the saved role, not stored.
**Screens:** Role Setup tab (laptop first, works on iPhone); the New role dialog's landing.
**Source:** UX overhaul review §12.4, decision D8 (hiring manager, 2026-12-15). Patterns from BambooHR's Create job opening (step list with ticks, Save & finish later) and Greenhouse.

| Step | Holds today's | Done when |
| --- | --- | --- |
| 1 Details | Role details form: title, ministerial, works with minors | The role has a title (always, after create) |
| 2 Application | Online applications card, plus the application form questions moved out of the Candidate steps card | Online applications off, or on with a public description |
| 3 Stages | Stage editor | At least one stage |
| 4 Candidate steps | Steps editor without the form questions | Always done (steps are optional); shows "None" when empty |
| 5 Review and open | New: summary of 1–4, the status line, Open the role, and the role's legal hold card (admins) | The role is not Draft |

## Requirements

- **E07-REQ-119 — Five steps:** The role Setup tab shall show five steps in order, Details, Application, Stages, Candidate steps and Review and open, with one step shown at a time and the step kept in the address (step=).
- **E07-REQ-120 — Step list:** At 1100px and wider, the Setup tab shall list the five steps down the left side, each with a done mark worked out from the role's saved setup, and any step opens with one click.
- **E07-REQ-121 — Phone steps:** Below 1100px, the Setup tab shall show "Step <n> of 5 · <name>" above the step, with a menu that lists all five steps.
- **E07-REQ-122 — Next and back:** Each step shall end with Back and Save and continue, which saves the step through its existing action and opens the next step only when the save succeeds.
- **E07-REQ-123 — Finish later:** WHILE a role is Draft, each step shall offer Save and finish later, which saves the step and returns to the Roles list with the role still Draft.
- **E07-REQ-124 — Application step:** The Application step shall hold Take applications online, the public description, the application form questions and a link to preview the public job page.
- **E07-REQ-125 — Review and open:** The Review and open step shall list each step with a short summary and an Edit link, and WHILE the role is Draft offer Open the role through the existing status change.
- **E07-REQ-126 — Open blocked:** IF a required step is not done when a user selects Open the role, THEN the hiring dashboard shall name the missing step and link to it, and leave the role Draft.
- **E07-REQ-127 — After opening:** WHILE a role is not Draft, the steps shall act as sections: any step opens directly, Save and finish later is hidden, and setup-version rules and refusals stay as today.
- **E07-REQ-128 — New role lands:** WHEN a user creates a role, the hiring dashboard shall open its Setup tab at the Details step.

## Invariants & Boundaries

- Binding invariants: `INV-9`
- Every save goes through today's actions (`updateRoleAction`, `updateRolePublicAction`, `saveStagesAction`, `saveStepsAction`, `changeRoleStatusAction`), so audit events and setup-version rules are unchanged.
- Form questions and steps share `saveStepsAction`. Each of steps 2 and 4 posts the part it edits with the other part as last saved.
- The stage editor keeps its refusals (including the archived count from story 19) and its version rules once the role has left Draft.
- Must not change: who may edit setup; the public jobs page; any permission in `src/identity/permissions.ts`.
- Type and colour follow the staff-app rules in `docs/brand/DESIGN.md` (sans only, sentence case, nothing under 12px, Terracotta for the one primary action: Save and continue, or Open the role on the last step).

### Files this story owns

- `app/(staff)/roles/[roleId]/setup/page.tsx`
- `app/(staff)/roles/[roleId]/setup/setup-steps.tsx (new)`
- `app/(staff)/roles/[roleId]/setup/review-step.tsx (new)`
- `app/(staff)/roles/[roleId]/setup/role-details-form.tsx`
- `app/(staff)/roles/[roleId]/setup/online-applications-form.tsx`
- `app/(staff)/roles/[roleId]/setup/stage-editor.tsx`
- `app/(staff)/roles/[roleId]/setup/steps-editor.tsx`
- `app/(staff)/roles/new-role-dialog.tsx (landing only)`
- `tests/e2e/setup.spec.ts and specs that use the setup cards`

Lane C owned `setup/**` and is finished; this story takes it over. `new-role-dialog.tsx` changes only where it lands after create.

## Verification

| Case / ID | Input / Condition | Expected Observable Output | Check Method |
| --- | --- | --- | --- |
| E07-REQ-119 | Open Setup on a Draft role, reload on step 3 | Stages step shown after reload | e2e |
| E07-REQ-122 | Save and continue on Details with an empty title | Error shown, still on Details | e2e |
| E07-REQ-123 | Save and finish later on Application | Roles list; role still Draft | e2e |
| E07-REQ-126 | Open the role with online applications on and no description | "Application isn't finished" with a link to step 2; role still Draft | e2e |
| E07-REQ-127 | Open role, pick step 3 directly | Stages step opens; no Save and finish later | e2e |
| E07-REQ-128 | Create a role from the New role dialog | Lands on Setup, step 1 | e2e |

Verify: On a laptop in Safari, create a role and walk the five steps with Save and continue; each step's tick appears on the left and reload keeps the step. Choose Open the role with no stages and check it names Stages and links there. Leave mid-way with Save and finish later and check the role is still Draft on the Roles list. On iPhone Safari, open the same role's Setup: "Step 2 of 5 · Application" shows, the step menu lists all five, and Back and Save and continue are not hidden by the Safari toolbar.

### Safari and iPhone check (person, on the preview)

On a laptop in Safari, create a role and walk the five steps with Save and continue; each step's tick appears on the left and reload keeps the step. Choose Open the role with no stages and check it names Stages and links there. Leave mid-way with Save and finish later and check the role is still Draft on the Roles list. On iPhone Safari, open the same role's Setup: "Step 2 of 5 · Application" shows, the step menu lists all five, and Back and Save and continue are not hidden by the Safari toolbar.

## References

- parent — _bmad-output/initiative-hiring-dashboard/tickets/epic-ux-overhaul/epic-ux-overhaul.md, section Requirements
- design — _bmad-output/initiative-hiring-dashboard/ux-overhaul/ux-overhaul-review.md (§2.3, §9 D8, §12.4)
- design — docs/brand/DESIGN.md, section App typography (staff app) and Interactive states

## Notes

- Decision: 2026-12-15 — D8, the hiring manager chose a stepped role setup after the rest of Epic 7.
- Left out from BambooHR: the Automated emails and Job boards steps (we have neither), and the fixed numbered blank stage slots.
- Setup stays laptop-first (D6); the phone layout only has to work, not be optimised.
