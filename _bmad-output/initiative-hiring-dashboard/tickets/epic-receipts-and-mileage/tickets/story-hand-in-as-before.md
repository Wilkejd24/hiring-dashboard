# Story 21.11: Hand in the way the old app did

The hiring manager, 2026-12-24, asked what handing in should do without Finance: "Regarding receptis: Again i'm going to point you back to the original app and how it functioned."

So the old app decides how this works, not only how it looks. Read its `src/components/HandIn.tsx`, `src/components/MileageManager.tsx`, `src/lib/packet.ts` and `src/lib/mileage-report.ts` first. This story applies while Finance is not in use (21.10). When someone has finance access again, handing in to Finance works as it does today.

## Receipts: Hand in

- Same screen: tick what to hand in, everything with an account already ticked. **Receipts only.** Trips have their own report (below).
- **The big button is "Create PDF · 3 items · $184.20".** One press opens the PDF of exactly what is ticked and marks those receipts handed in. Under it: "Church card $x · Pay me back $y" and "They'll be marked handed in. You can undo this."
- Then: "Handed in 3 receipts." with **Undo** and **Get the PDF** again.
- They are marked first and the PDF is made from that hand-in, so the PDF and what is marked can't differ. The new tab must open from the press itself, because Safari blocks one opened later. If marking fails, the tab closes or says so, and nothing is marked.
- A receipt with no account starts unticked with the account picker in its row. As before, it can be ticked anyway: "Ticked without an account: its page will say No account." A receipt that still needs checking has to be checked first, as today.
- **More options**, as before: include a summary page, order (by date, grouped by account), **Mark them handed in** (on; turned off, the PDF opens and nothing changes), and the spreadsheet as CSV or XLSX, which never marks anything.
- Earlier hand-ins stay reachable, each with its PDF and Undo, under "Handed in".
- "Pay me back" stays as the label for something bought with one's own money: the office needs it on the paper. It is not the "paid back" state, which stays hidden (21.10).

## Mileage: Make report

- The Mileage screen has the period, its total, and **Make report**, as before. The report lists every trip in the period, with miles, rate, totals and whatever else the old report prints, signature lines included if it has them. PDF, Excel and CSV.
- **Making the PDF marks its trips handed in, with Undo.** The hiring manager asked for this on 2026-12-22 ("make sure that when you hand in milelage it gets marked as handed in"); the old app did not do it. Trips already handed in still print in the report and are not marked twice.
- A trip with no rate prints as "no rate", is not counted, and is not marked.
- The dark bar on Mileage counts trips and opens Make report; on My receipts it counts receipts and opens Hand in.

## Email it to the office

The hiring manager, 2026-12-24: "yes we emailed it all the time. Our office manager who inputs reciepts really appreciated that function since it meant we could send it right to her."

- **Emailing is as easy as making the PDF.** On Hand in, the bar at the bottom has two buttons: **Email it** and **Create PDF**, with the count and total above them. In the old app Email sat under More options; people use it all the time, so it comes out. Make report on Mileage has Email beside PDF, Excel and CSV.
- Under Email it: "Sends to office@example.org, with a copy to you." Pressing it sends the same PDF, marks what is in it handed in (unless "Mark them handed in" is off), and says "Emailed 3 receipts to … You were copied. They're now handed in." with Undo. Undo can't take an email back, so it says so: "The email has already gone."
- **Marked only once the email service has accepted it.** If sending fails, nothing is marked and the person is told. A double press or a retry must not send twice: use one idempotency key per press.
- The email is the old app's: who it is from by name in the subject and text, count and total, reply goes to the person, copy to the person, PDF attached.
- **Where it goes:** each person has "Send reports to" in Receipts settings, up to five addresses, as before. **New: an admin sets the church's address once in Settings, Receipts, and everyone starts with it,** so nobody has to type it. A person can change their own. With none set, the button is replaced by a link to set it.
- Sent only when a person presses the button. Never automatic. Signed-in staff, their own receipts and trips only. A limit per person per hour, like the other senders. Log who sent, how many items and to how many addresses, never the addresses or contents.
- **Size:** the email service has a limit and a Worker has little memory, and the PDF has to be held whole to be attached. Work out a safe limit, measure it with real-sized photos, and past it say: "This is too big to email in one go. Untick some, or create the PDF and send it yourself." Nothing is marked.
- Migration 0086: the person's addresses and the church's. Tests never send real email.

## Walkthrough

The practice steps for handing in show the same button and words. Still nothing saved and no file.

## Check against the old app

Go through the old app's receipt and mileage screens one by one and list what the portal does differently in how it works. Fix what this story covers. Send HQ the rest as a short list; don't change it.

## Tests

- Email: accepted, refused, timed out, too big, pressed twice, no address, another person's receipts, the church's address changed later (people who never chose their own follow it).
- What is ticked, what the PDF holds and what is marked are the same, also when something changed after the page loaded.
- Undo, a failed save, a receipt with no account, "Mark them handed in" off.
- A mileage report over a period with handed-in, new and unrated trips.
- With finance access held by someone active, handing in works as it does today.
- Someone else's receipts and trips can't be printed or marked.
