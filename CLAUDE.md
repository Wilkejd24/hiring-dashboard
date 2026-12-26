# How this app is organized

The owner's rules (2026-12-26): "Organize this app so someone brand new could read it. Put screens in pages, shared pieces in components, and anything that saves or loads in data. Give every file one job, and keep each one under 300 lines. Before you write something new, check whether it's already there."

## Where things go
| What | Where | Today, until the move (epic 25) |
| --- | --- | --- |
| **Pages**: the screens | `app/`. The framework makes a page's web address from its folder, so this is our "pages" folder. A folder holds its `page.tsx` and the pieces only that screen uses. | already there |
| **Components**: pieces used by more than one screen | `components/` | `app/ui/`, and shared files directly in `app/(staff)/` |
| **Data**: anything that saves or loads, and the rules about it | `data/` | `src/` |

- Never make a folder called `pages`: the framework gives that name another meaning and it breaks the build.
- Until the move, add to the places in the last column. Don't start `components/` or `data/` beside them.
- A screen never talks to the database. It calls `data/access/`, which checks permission and writes the log. Lint enforces this.
- README.md, "Layout", says what is in each data folder.

## Every file
- **One job**, and a name that says it. If the first sentence about it needs "and", split it.
- **300 lines at most**, tests and styles included. `tests/integration/file-size.test.ts` checks it. Files that were longer on 2026-12-26 are in `scripts/long-files.json`, each with the length it may not pass. When you split one, take it off the list. Never add one or raise a number.
- Split by job, not by line count: never `part-2`, `helpers` or `utils`.
- Splitting or moving changes no behavior and no wording, and goes in a commit of its own.

## Before you write something new
1. Search for it: the words on the screen, the verb (`git grep -n "formatDay"`), and the folder where it would live.
2. If something close is there, use it or extend it. Needed by a second screen: move it to components, don't copy it.
3. If you still write a new one, say in the PR what you looked for.

## Always
- The repository is public: no real names, emails, private addresses, ids or secrets in files, commits or PRs.
- Never edit a merged migration. Never skip or weaken a test.
- Checks: `npm run typecheck`, `npm run lint`, and the tests you touched. Browser specs by exact name; a bare word can match the whole path and run them all.
- Look and wording: `docs/brand/DESIGN.md`.
