# Story 17.4: Easy stage changes

Hiring manager's request, 2026-12-22: "we also need to be able to easily add and remove stages. Sometimes things change or I forget something. It can't require a deep dive into settings."

## Stages belong to the role (amends AD-5)

Open applications use the role's current stages, whichever setup they applied under: moves, board, needs you, reports, search, profile, import. Candidate steps, form questions and answers stay as the applicant got them. Ended applications and history keep their stage names. Someone left in a removed stage shows as "name (removed)" and can be moved out. No migration.

## Quick changes

- Board: "+ Add stage" after the last column; ⋯ on each column: Rename, Add stage after this, Move left, Move right, Remove….
- Elsewhere: "Edit stages" in the role's ⋯ menu (not on Setup, which has its editor).
- Adding asks only for a name (position preselected, changeable). Saved at once, with Undo except when people were moved.
- Remove: empty stage, one confirmation. With people (archived included): choose where they go; move and removal are one transaction, history says "Stage removed: <name>", no email. The last stage stays.
- `role.manage` only; not on Filled roles. The Setup editor follows the same remove rule.
- A change applies to the newest stages; if the same stage was changed meanwhile, it is refused with what changed.

Stages are never shown to applicants.
