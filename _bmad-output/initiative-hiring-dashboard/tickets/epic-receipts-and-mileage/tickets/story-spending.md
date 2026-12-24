# Story 21.5: Spending

Hiring manager, 2026-12-24: "Make sure if i have a category in spending i can toggle to see my spending in that category and total spending which tally's up all staff spending in that category". A category is an account in the chart. Look: `ux-receipts-2026-12/spending*.jpg`.

## The page
- Every category the person has spent in during the chosen period (this month, last month, this year, last year), with their amount, most first.
- Opening a category gives a switch: **Mine** and **Everyone**.
  - Mine: their total and the receipts behind it, each opening the receipt.
  - Everyone: one total for all staff in that category and period, and "Yours: $x of it". **No names, no receipts, no number of people.**
- The switch is there for every staff member, but only for categories they have spent in themselves during that period. Someone else's category answers as if it does not exist.
- People with finance access see every category, and under Everyone the totals by person. Receipts that are not handed in yet stay private there too: only their amount counts.

## The look, changed while building
2026-12-24: "i'd prefer the spending look like it did in the app". The page follows the old app's Spending screen instead of `spending*.jpg`: period chips, the wheel with the total in the middle, and account lines that open in place. The rules below do not change, so Mine and Everyone sit inside an open line, not at the top of the page as the old app's admin switch did. The old app's "All time" and "Custom" are not built. As there, the page starts on This year. Mileage is a line and a slice. Pictures: `ux-receipts-2026-12/built-spending-*.jpg`.

## What counts
- Every saved receipt, handed in or not, by its date. Drafts not checked yet do not count. A receipt split over accounts counts each part in its own category.
- Receipts with no account are one line, "No account yet", with no Everyone view.
- Trips have no category. They are a separate line, "Mileage", mine only (everyone's for finance access).
- A category is matched by account number within the year's chart.

## Rules
- One read in the access layer returns totals only; it never loads another person's receipts. Checked on the server, not by hiding the switch.
- Mine and Everyone use the same query, so they cannot disagree.

## Tests
The totals equal the receipts behind them; splits, drafts, no account, year change; a category the person has not used is refused; the exact fields returned for Everyone; finance access on and off.
