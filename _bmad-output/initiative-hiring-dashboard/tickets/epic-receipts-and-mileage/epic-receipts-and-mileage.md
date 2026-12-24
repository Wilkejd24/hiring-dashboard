# Epic 21: Receipts and mileage

**Goal.** Staff add a receipt or a trip in the portal, hand it in, and know when they are paid back. The separate receipt app is then switched off. Started 2026-12-24 at the hiring manager's request.

**Status.** Approved on 2026-12-24: "Build it like that, with the Finance page". The look is `ux-receipts-2026-12/`.

**Source.** The receipt app (`Wilkejd24/receipt-tracker`): about 11,500 lines, SQLite and files on one volume, its own passwords. Its flow is good and people know it: keep the flow, wording and rules, change the look to the portal's.

## What moves
- Add a receipt by photo or file; the app reads vendor, date, total and account; the person checks it. Several files per receipt, splits across accounts, church card or own money.
- Chart of accounts by year, suggestions learned from the person's own choices.
- To hand in, handed in, paid back; the PDF with one receipt per page; CSV and spreadsheet.
- Trips with address search, driving miles, usual trips, rates by date, and the mileage report.
- Spending by account. For each category a person has spent in, a switch shows their own spending or the total of all staff, without names. Finance access sees every category, and by person.
- A photo taken without signal waits on the phone and uploads later.

## What does not move
Its passwords, invites, password resets, backup page and setup screens. The portal's sign-in and access levels replace them. Its iPhone share shortcut and Home Screen icon stop working when it is switched off; people are told before.

## Hand in and Finance (approved)
Today a hand-in is a PDF that the person sends to finance, and people mark their own receipts paid back. **New:** "Hand in to finance" puts it in a Finance page in the portal, where someone from finance opens the PDF, marks it paid back or done, or sends one receipt back with a note. The PDF stays. Still to ask before story 4 goes live: who in finance gets this access.

## Stories, one PR each
1. **Base and chart of accounts.** Tables, permissions, chart by year with import, mileage rates. Nothing visible to staff.
2. **Add and check a receipt.** Phone first: photo or file, reading, check, my receipts.
3. **Mileage.** Log a trip, usual trips, rates, trips list.
4. **Hand in and Finance.** Hand in receipts and trips together, PDF and spreadsheet, Finance page.
5. **Spending.** By account, own and everyone.
6. **Moving the data.** Import from the old app's own backup file; a trial with a copy first, totals compared per person and per year; then the switch. The old app never recorded whether a trip was handed in. Hiring manager, 2026-12-24: "all the current trips were handed in". So every trip added to the old app up to 2026-12-24 comes over as handed in, and does not appear in Finance as waiting; trips added after that day come over as to hand in, and each person can check them.

The module opens to nobody, then to admins to try, then to everyone (a setting, story 1). It opens to everyone only when story 4 is live, the hiring manager has tried it and the data has moved. Until the switch, the Receipts button keeps opening the old app, so nobody works in two places.

## Rules
- Receipts are private: only the person and, once handed in, those with finance access see them. The one thing shared with all staff is a category total without names (story 5). A hiring manager or interviewer gets nothing from their hiring role.
- A file already uploaded is never changed; edits make a new copy. Amounts are whole cents and miles whole hundredths, rounded as in the old app.
- What was handed in cannot be changed by the person until finance sends it back or the person takes the hand-in back before finance has acted.
- No amounts, vendors, card digits, addresses or places in logs, audit details or emails. Home addresses stay private and never print in a report.
- No email goes out unless a person presses Send.
- No purchase. Reading receipts uses the AI key the portal already has; HQ checks the expected use and cost against the old app's before story 2 goes live, and address search stays on the free services it uses now.

## Technical notes to settle in story 1
- `better-sqlite3`, `sharp`, `heic-convert`, `pdftoppm` and `archiver` do not run on Workers. Resize and turn HEIC into JPEG in the browser before upload, and keep the original file too. A browser that cannot open a HEIC says so and still keeps the file. PDF receipts go into the packet as PDF pages, not pictures.
- Large packets: Workers have a memory limit; measure a packet of 100 photo receipts before choosing how to build it.
- Files go through `src/platform/files.ts`, AI calls through `src/platform/ai.ts`.
- Matching old accounts to portal people is done by HQ from the backup, never in a file or commit: the repository is public.

## Done when
On a phone, a made-up person photographs a receipt, logs a trip and hands both in; finance marks it paid back and the person sees it. After the move, every person's totals per year equal the old app's, and the old app is read-only.
