# Story 21.4: Hand in and Finance

A person hands in receipts and trips together; finance pays back, or sends one back. Look: `ux-receipts-2026-12/receipts-hand-in.jpg`, `finance.jpg`. The PDF and spreadsheet follow the old app (`src/lib/{hand-in,packet,mileage-report,tabular}.ts`).

Hiring manager, 2026-12-24: "make sure that when you hand in milelage it gets marked as handed in". The old app never did this: its trips have no status. Here a trip has the same life as a receipt.

## Hand in
- One screen: receipts and trips that are to hand in, ticked, with subtotals for own money, church card and mileage. Trips can be handed in with receipts or alone.
- Not ready, and says why: a receipt that needs checking or has no account; a trip with no rate for its date.
- **Pressing "Hand in to finance" marks every ticked receipt and every ticked trip as handed in, in one transaction: all or none.** Each shows "Handed in" and the date in My receipts, in Mileage and on its own page, at once.
- A trip keeps the rate of that moment (`rate_ten_thousandths` on the hand-in's row): a later change of rate does not change it.
- Handed in means it cannot be changed, deleted or handed in again, on every path. Pressing twice, or on two phones, makes one hand-in.
- Take back: the person may take the whole hand-in back until finance has acted on it. Everything in it is to hand in again.
- Making a PDF or spreadsheet for oneself changes no state and says so.

## Finance (needs `receipts.finance`)
- Hand-ins waiting, oldest first: who, when, how many, own money, church card, mileage. Then those finished, with search by person and year.
- Open one: the receipts with pictures, the trips with date, purpose, from, to, miles, rate and amount, and the PDF and spreadsheet.
- "Mark paid back": own-money receipts and trips become paid back, church card receipts become done; the hand-in is finished, with who and when. Can be undone.
- "Send back" one receipt or one trip with a note: only that one is to hand in again, with the note shown to its owner; the rest stays.
- Finance sees only what is handed in, never drafts, and never Home's address. Nobody finishes their own hand-in, unless they are the only person with finance access; then it is recorded as such.

## Telling people
- Needs you: for finance, hand-ins waiting; for the person, one sent back with its note. "Paid back" shows on the item. No email.

## PDF and spreadsheet
- PDF: a summary, own money and church card and mileage apart, trips as a table, then one receipt per page; PDF receipts as their own pages. Measure memory on Workers with 100 photo receipts before choosing how to build it, and report the figure.
- Spreadsheet: safe against formulas typed into a field. Mileage total rounded once.

## Tests
Trips: handed in alone, and together with receipts; the state on all three pages; cannot be changed, deleted or handed in again; sent back alone; taken back; paid back; undone; the rate kept after the rate changes. A failure halfway leaves nothing handed in. Two hand-ins at the same moment. Finance access off and on, own hand-in. Totals on screen, PDF and spreadsheet equal. Browser: a phone hands in receipts and a trip, finance sends the trip back and marks the rest paid back, the person sees both.
