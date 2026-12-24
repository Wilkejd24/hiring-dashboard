# Story 19.22: Access by person and module

The hiring manager, 2026-12-24: "since we're a small staff i'd rather set module access individually and then permissions based on the module."

Status: agreed in its thread on 2026-12-24 ("Build it as drawn"); the drawings are on `claude/module-access`, `ux-module-access-2026-12/`. Being built.

## Today

One app role for everything (admin, hiring manager, interviewer, staff), which is really a hiring role; two switches on the person (finance, communications); and "Who can use it" (nobody, admins, everyone) for Receipts and for Communications in Settings. So access is decided in three places.

## Wanted

One place: the person's page in Settings, People. Each module has one row: off, or on with a level that belongs to that module. The words below are a first proposal, to be settled with the drawings.

| Module | Levels |
|---|---|
| Hiring | Off · Interviewer (reads candidates, adds own notes) · Hiring manager (all hiring work) |
| Onboarding | Off · Can view · Can manage |
| Receipts | Off · Own receipts and mileage · Also sets it up (accounts, rates). Finance stays its own switch, hidden or quiet while nobody uses it |
| Communications | Off · Can view and ask · Can manage |

**Portal admin** is apart from the modules: people, Home, the access log, exports, deleting for good, moving from the old app, connecting Planning Center.

- The "Who can use it" settings for Receipts and Communications go away, and so does the one app role as people see it.
- Adding a person asks the same questions, with a sensible start, so that adding all the staff is quick. One list shows who has what at a glance.
- Off means off: no menu entry, Home tile, count, search result, page, file or action, checked on the server. What a person made is kept, and is there again when it is turned back on.
- A task given to someone (an onboarding task, a design job) can still be seen and done without the module.

## Settled

- Portal admins have every module by themselves.
- A new person starts with their own receipts and mileage, and can view and ask in Communications.
- Turning a module off deletes nothing. It first shows what is still in the person's hands.
- Finance stays a quiet line under Receipts.

## Rules for the build

- Nobody gains or loses anything on the day it ships: today's roles, switches and "open to" settings are turned into rows by the migration, and a test compares every permission before and after.
- `src/identity/permissions.ts` stays the one place that decides. Code asks for a permission, never for a role or level by name. Lists of people (who can be picked, who is emailed) follow the same rule.
- There is always at least one active admin. Nobody can raise their own access. Every change is logged with before and after, and works at once for people who are signed in.
- Committee and new-hire links are not staff access and don't change.
- Migration 0087. HQ does a separate security read before release.
