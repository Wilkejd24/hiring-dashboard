# Story 21.1: Base and chart of accounts

Everything the receipt module stands on. Staff see nothing new yet. The old app is the reference for behaviour: `git clone --depth 1 https://github.com/Wilkejd24/receipt-tracker` (public, read only; never push to it).

## Who may do what
- **Finance access** is a switch on a person, apart from their hiring level: `user.finance_access`, off for everyone. Set in Settings → Users by whoever manages users, with one line saying what it gives: "Sees every receipt and trip handed in, and marks them paid back." Recorded in the access log.
- Permissions, decided only in `src/identity/permissions.ts`:
  - `receipts.use`: every active person, all levels.
  - `receipts.finance`: only people with finance access. **No level brings it, admin included**; an admin can switch it on for themselves, and that is recorded.
  - `receipts.set_up` (chart, rates, who the module is open to): admins and people with finance access.
- `can()` takes a role today. Extend it so one person's switch counts, without loosening any check that exists. Read the switch from the database with the session, so switching it off works at once.

## Who the module is open to
One setting: nobody (the start), admins, everyone. The module's tile, menu entry and pages follow it; a closed module answers as a page that does not exist. Only Settings → Receipts is reachable before that.

## Tables: `src/receipts/schema.ts`, migration 0077 (`when` 1800300000000)
Make all of the module's tables now, so that stories 2 to 5 need no other migration. Follow this app's conventions (UUID v7, UTC times, church dates as `date`, checks and foreign keys), not the old app's.
- settings (one row: open to, church address and point, rate last checked and how often to remind)
- account (year, number **as text**, name, group, order, retired at; unique by year and number)
- receipt (owner, name, vendor and its normalized form, date, subtotal, tax, tip, total, currency, paid with, card last four, purpose, own money or church card, state, reading state, confidence, draft, times)
- receipt split (receipt, account, amount, note, order), receipt line item, receipt file (order, kind, original, readable copy, thumbnail, pages, SHA-256), receipt reading (model, error code, attempts, duration; **no raw answer kept**)
- trip (owner, date, miles in hundredths, round trip, purpose, from and to with label and point), usual trip, mileage rate (from, to, ten-thousandths of a dollar)
- hand-in (owner, handed in at, state, finished by and at) and what it holds: receipts and trips, each with sent back at, by and the note
- account choice (owner, vendor, suggested, chosen), and per person: home label and point, the area to search near, role title used for suggestions
- States: to hand in, handed in, paid back, done (church card). A receipt or trip is in at most one open hand-in.
- An old id column (unique, nullable) on account, receipt, file, trip, usual trip and rate, for story 6. Nothing else about the old app.

Amounts are whole cents, miles whole hundredths, rates whole ten-thousandths. Money for trips is summed exactly and rounded **once, on the total**. Bring over the old app's pure rules with their tests: chart year for a date, chart parsing, money, miles, rates, trip totals, vendor normalizing.

## Settings → Receipts
Tabs or sections in the look of the other settings pages, phone and desktop:
- **Accounts:** choose a year; list with number, name and group; search; add, rename, retire and bring back; add a year by copying the last or empty. **Import** a CSV or pasted list: shows what will be added, renamed and retired before anything is saved. Nothing is ever deleted. An import that would retire more than half of the year's accounts asks again.
- **Mileage rate:** the rate now, earlier rates, add one; dates may not overlap. "Is this still the IRS rate?" with "Still correct" and how often to ask (1, 3 or 6 months). A line in Needs you for people who may set it up, only once the module is open to everyone.
- **Open to:** nobody, admins, everyone, each explained in one line.

## Rules
- A person's receipts are theirs. Write the access layer now with three paths only: own, handed in for finance, and totals per account without names (for story 5). A hiring manager or interviewer gets nothing from their hiring level.
- No amounts, vendors, places or card digits in logs or audit details: ids only.
- Pages reach data only through `src/access`; add `src/receipts` to the lint rules like the other modules.
- Deleting or deactivating a person never deletes financial records. Erasing an applicant does not touch them.

## Tests
Finance access: off by default, on, off again within a session, no level brings it, admin without it refused. Closed module: page not found for each state and level. The full lists in `staff-access.test.ts`. Migration on an empty and a filled database. Import: add, rename, retire, duplicates, "5050.1", nothing deleted, the ask-again limit. Overlapping rates. The rounding rule with a case where rounding per trip gives another total.
