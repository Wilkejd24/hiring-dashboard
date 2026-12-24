# Story 21.4: Hand in and Finance

A person hands in receipts and trips together; finance pays back, or sends one back. Look: the old app (`story-old-app-look.md`; `ux-receipts-2026-12/old-app-*.jpg`, and `src/components/HandIn.tsx` there); Finance as `finance.jpg`, in the same style. The PDF and spreadsheet follow the old app (`src/lib/{hand-in,packet,mileage-report,tabular}.ts`).

Hiring manager, 2026-12-24: "make sure that when you hand in milelage it gets marked as handed in". The old app never did this: its trips have no status. Here a trip has the same life as a receipt.

## Hand in
Hiring manager, 2026-12-24: "How do you hand stuff in, the old app amde this easier." **Two taps when everything is ready.**
- **The dark bar**, as in the old app, at the bottom of My receipts and of Mileage whenever something is to hand in: "5 to hand in · $152.46", what still needs something, and "Hand in". Counts receipts and trips together. On a desktop the same, at the bottom of the column.
- **Portal Home**: the old app's dark "Ready to hand in" card, with the amount, how many, "Hand in now", and what is waiting to be paid back. Only when there is something, and only for someone the module is open to.
- **The Hand in screen**, laid out as the old one: everything ready is already ticked, "Select all", receipts then trips, the account picked right in the row for a receipt without one (it then ticks itself), More options (closed), and one big button at the bottom: "Hand in · 5 items · $152.46", with church card, pay me back and mileage under it. Trips can be handed in with receipts or alone.
- After it: "Handed in 5 items" with **Undo**, as in the old app. Undo is the same as taking back. "Get the PDF" is offered there and in More options; nobody needs it to hand in, since finance sees everything in the portal.
- Not ready, and says why: a receipt that needs checking or has no account; a trip with no rate for its date.
- **Pressing "Hand in" marks every ticked receipt and every ticked trip as handed in, in one transaction: all or none.** Each shows "Handed in" and the date in My receipts, in Mileage and on its own page, at once.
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
