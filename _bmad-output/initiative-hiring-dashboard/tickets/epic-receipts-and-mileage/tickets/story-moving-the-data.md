# Story 21.6: Moving the data

Read the epic. An admin makes a backup in the old app (its own Backup button: a zip with `app.db`, a SQLite file, and `files/`), chooses that file on a page in the portal, checks what will move, and presses Move. Nobody else handles the file, and nothing of it is ever written to the repository, a log or an audit detail.

## The page: Settings → Receipts → Move from the old app (`receipts.setup`)
1. **Choose the backup.** The browser opens the zip and reads the database there; only what is needed is sent. Passwords, tokens, share keys, sign-in attempts, report addresses and saved filters are never sent.
2. **Who is who.** Each old account beside a portal person, matched by email, else chosen from a list. "Leave out for now" is always possible: a person who is not in the portal yet can be moved later with the same or a newer file.
3. **Check before moving.** For each person and year: receipts, their total, trips and miles, and what each will become (to hand in, handed in, paid back, done). Anything that does not fit is named, with what will happen to it. Nothing has been written yet.
4. **Move.** Progress in plain numbers. Closing the page or losing the connection does no harm: starting again with the same file carries on.
5. **Compare.** The same table, old beside new, counted again from the portal's own database and files. All equal says so in one line; a difference is named.
- **Take it back**: removes what was moved, its files included, while the module is not open to everyone and only what nobody has changed or handed in since. Asks first and says how many.

## What becomes what
| Old | New |
|---|---|
| receipt not submitted | to hand in; a draft stays a draft |
| receipt submitted | handed in, inside one open hand-in per person per day it was submitted, so finance can finish it |
| receipt reimbursed | own money: paid back; church card: done. No hand-in |
| "pay me back" on / off | own money / church card |
| trip added up to 2026-12-24 (church time) | handed in, with no hand-in: not waiting in Finance, not counted as owed |
| trip added later | to hand in |
| accounts, rates | matched by year and number, or by dates; only missing ones are added. What the portal has is never changed; a clash is named in step 3 |
| usual trips, home or area, role title, the church's place, account choices, line items, splits | the same, only where the portal has nothing yet |
| originals, processed copies, thumbnails | untouched bytes; the sha256 is checked after storing |

## Rules
- `old_id` makes it repeatable: a second run adds what is new and changes nothing that is there, even when the person has edited it since.
- One person at a time, all of their rows in one change; files first, so no receipt ever points at a missing file. A file that is missing in the backup is named and the receipt still moves.
- The server checks everything again: ids, sizes, file kinds, owners, amounts, the database's own limits. It never trusts the browser's totals.
- A Worker has little memory: rows in parts, files one at a time.
- Reading SQLite in the browser needs a free library, loaded on this page only. The page's security rules may be loosened for this page only, and no more than needed.
- If a migration is truly needed, ask HQ for the number.

## Tests
A made-up backup built in the test from the old app's schema: every state, splits, a HEIC, a PDF, a missing file, a clash of accounts, a person left out and moved later, a run that stops halfway, a second run after an edit, trips on both sides of the cut-off (and near midnight), take it back. Totals per person and year equal. Refusals for everyone without `receipts.setup`. Browser: the whole walk with a small zip.
