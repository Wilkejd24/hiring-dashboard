# Story 16.2: Hiring lead and team per role

## What

A role has one hiring lead and any number of team members (staff accounts), set on role setup step 1 and shown on the role pages. "Only the hiring lead, team and admins can see this role" is off by default.

## The rule (`src/access/role-limit.ts`, the only place it lives)

- Checked on the server by `withAccess` and `assertAccess` for every record of a role or candidate; list reads filter with `roleScopeTx`.
- Admins always have access. App-role permissions still decide what a person may do.
- A refusal is recorded (`refused`, rule `limited_role`) and names no role or candidate.

## Defaults chosen (change if wanted)

- An invited interviewer (an interview not cancelled) may view that candidate, find them by search, write their own note and answer the invitation. A hiring manager who is only invited gets the interviewer's controls.
- An onboarding task assigned to someone outside the team does **not** open the role to them.
- Saving a limit that would hide the role from the person saving it is refused (admins excepted).
- A candidate who also applied elsewhere stays visible in the other role, with no mention of the limited one.
- Archive, export and legal hold reach every application a person has, so they need all of them to be visible.
- Committee share links are unchanged: whoever holds a link sees what was put on it.

## For other stories

A new record type must be added to the targets in `role-limit.ts` (a test fails otherwise). A new list of candidates or roles must filter with `roleScopeTx` and `canSee`. Moving someone to another role must check the target role too. New staff emails about a candidate must only go to people who may see them.
