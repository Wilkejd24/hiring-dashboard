# Story 16.2: Hiring lead and team per role

## What

A role has one hiring lead and any number of team members (staff accounts), set on role setup step 1 and shown on the role pages. "Only the hiring lead, team and admins can see this role" is off by default.

## The rule (`src/access/role-limit.ts`, the only place it lives)

- Checked on the server by `withAccess` and `assertAccess` for every record of a role or candidate; list reads filter with `roleScopeTx`.
- Admins always have access. App-role permissions still decide what a person may do.
- A refusal is recorded (`refused`, rule `limited_role`) and names no role or candidate.

## Defaults chosen (change if wanted)

- An invited interviewer (an interview not cancelled) may view that candidate, find them by search, write their own note and answer an invitation they are on. A hiring manager who is only invited gets the interviewer's controls.
- An onboarding task assigned to someone outside the team does **not** open the role to them. The task's reminder email still reaches them.
- An email address that belongs to someone who applied only to limited roles cannot be added or imported by a person outside those teams. They are told "Only an admin can add this email address", with no name and no role.
- A candidate who also applied to a limited role keeps one name, email and phone. Changing those needs every one of their applications to be visible; the source can still be changed.
- The "a time was requested" email goes only to someone who may see the candidate.
- Saving a limit that would hide the role from the person saving it is refused (admins excepted).
- A candidate who also applied elsewhere stays visible in the other role, with no mention of the limited one.
- Archive, export and legal hold reach every application a person has, so they need all of them to be visible.
- Calendar events still go to the calendar connected for scheduling.
- Committee share links are unchanged: whoever holds a link sees what was put on it.

## For other stories

A new record type must be added to the targets in `role-limit.ts` (a test fails otherwise). A new list of candidates or roles must filter with `roleScopeTx` and `canSee`. Moving someone to another role must check the target role too. New staff emails about a candidate must only go to people who may see them.
