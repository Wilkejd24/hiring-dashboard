# Epic 25: Code someone brand new could read

The hiring manager, 2026-12-26: "Organize this app so someone brand new could read it. Put screens in pages, shared pieces in components, and anything that saves or loads in data. Give every file one job, and keep each one under 300 lines. Before you write something new, check whether it's already there. Save these rules in CLAUDE.md."

The rules are in `CLAUDE.md`, checked by `tests/integration/file-size.test.ts`. On 2026-12-26, 160 files were longer than 300 lines: 93 of the app's own, 1 script, 66 tests.

**Nothing changes for anyone using the portal**: no wording, look, address, permission, log line or speed.

HQ's reading of the three words: the framework ties a page's address to its folder under `app/` and reserves the name "pages", so `app/` is the pages folder; `app/ui/` and the shared files in `app/(staff)/` become `components/`; `src/` becomes `data/`.

## Order
1. **The rules** (HQ): CLAUDE.md, the check, the list.
2. **Split the long files, area by area**, each area in its own thread, only where nothing else is being built:
   - A: Hiring's screens (`app/(staff)/roles`, `onboarding`, `today`, `app/(apply)`)
   - B: Hiring's data (`src/hiring`, `src/comms`, `src/platform`, `src/records`, `src/core`, and their `src/access` files)
   - C: Receipts and Settings, screens and data, after time off is in
   - D: Communications, after attachments are in
3. **The move** to `components/` and `data/`, in one go and by a script that can be run again on the newest main, on a day when nothing else is open. Import paths, lint rules, tests that name folders, configuration and README's Layout go with it.
4. **The tests**, by area.
5. **Read it as a newcomer**: someone who hasn't seen the code finds five things from README and CLAUDE.md alone; what trips them is fixed.

Production has real data and there is no hurry: each part is a PR of its own, tested in full.

## Noticed on the way, for the move
- The first-name one-liner exists five times: `firstNameOf` in onboarding, `communications/week.ts`, two files under `roles/`, `src/access/today.ts`. One shared place, if they behave the same.
- `actor()` and `guarded()` are written again in the message, step, share link and bulk actions, and in keep-in-mind and records; the "Couldn't reach" and "Couldn't save" lines repeat in several files.
- The hiring, comms and receipts schemas each keep their own `utc` column helper; `src/core/column-types.ts` has one.
- Every icon in `app/ui/icons.tsx` is sent to every page. An icon only one screen uses could live beside that screen, which needs a line in DESIGN.md.
- The communications tables are not in the lint list that keeps pages behind `src/access/`.
- The same `isId` uuid check is written in several files.
- A comment in `src/comms/starter-templates.ts` names `messages.test.ts`; the check is now in `message-starter-templates.test.ts`.

## Where it stands (2026-12-26, evening)
1, 2 and 3 done: rules, no app file over 300 lines, the move (#385), and shared pieces out of single screens with the repeats joined (#386). Left: about 60 long test files (4), and the newcomer read-through (5).
The newcomer read-through (5) was done on #386: six changes to make, all six places found, 3 to 6 files opened each. Eight small fixes to README and names are with the thread.
Left apart on purpose, because they behave differently: two ways of taking a first name, about 20 inline uuid checks, other "Couldn't" wordings, the share image and committee pieces under `app/`. Not done: the icons that one screen alone uses.
