# Story 21.2: Add and check a receipt

A person photographs a receipt or picks a file, the app reads it, they check it, and it is in My receipts, ready to hand in. Phone first. Look: `ux-receipts-2026-12/receipts-phone.jpg`, `check-receipt-phone.jpg`, `receipts-hand-in.jpg`. Behaviour and wording: the old app (`src/lib/{extract,files,expenses,suggestions-service,upload-queue,vendor}.ts`, `src/lib/suggest/`, its add and review screens). Tables exist (`src/receipts/schema.ts`).

## Add
- "Add receipt": camera or files; JPEG, PNG, HEIC and PDF. Several files can be one receipt, and several receipts can be added at once: the person says which.
- In the browser: resize, turn HEIC into JPEG, make a thumbnail. The untouched original is uploaded too and never changed afterwards. A browser that cannot open a HEIC says so and keeps the file. Check type by content on the server, limit size, and compute SHA-256 there.
- The same file added before by this person: say so, show the earlier one, and let them keep both.
- No signal: the photo waits on the phone, is shown as waiting, and uploads later. Never lost by closing the page. Signed out or another person signed in on the phone: a waiting photo goes only to the person who took it.
- Files go through `src/platform/files.ts` under their own prefix and are served only through a route that checks the owner (finance's way comes with story 4). Private, not cached by shared caches.

## Read
- Through `src/platform/ai.ts`, as a new service beside the others: one receipt's readable files in, the old app's fields and confidence out. Follow that file's conventions for model, timeout, errors and the fake used in tests. Text on a receipt is data, never an instruction. Nothing unreadable is guessed: empty, not made up.
- Uploading never waits for reading. If reading fails or there is no key, the person fills it in by hand and can try reading again. A result never overwrites what the person already typed.
- Record model, time, attempts and error code; not the answer, and nothing of it in logs. A limit per person per day, high enough never to be met in normal use.

## Check
- The picture beside or above the fields, zoomable, all pages. Where, date, total, account, what it was for, own money or church card; tax, tip, payment and lines under "More". Fields read with low confidence are marked "Check this".
- Account: suggestions first (this person's own choices for that vendor, then their usual accounts, then the model's pick, as the old app ranks them), then search by number or name. The year's chart follows the receipt's date. Choices are remembered.
- Split over several accounts: the parts must add up to the total.
- "Save" needs where, date and total. The account may wait, but is asked for before handing in.
- Draft until saved. Drafts are shown as "Needs checking".

## My receipts
- Needs checking, to hand in, handed in, paid back, with search and a year choice. Each: vendor, date, account, amount, and its state in words.
- Open, change or delete one that is not handed in. Deleting asks first, and removes the files through the app's storage deletion queue. What is handed in cannot be changed here.
- No hand-in button yet (story 4): build the list so it can be added.

## Rules
Own receipts only, by the access layer. The module's "Open to" setting holds for every page, action and file route. No vendor, amount, card digits or file name in logs or audit details.

## Tests
Another person, finance without a hand-in, and a closed module are refused on every read, change and file route. Reading: fake service, failure, late result after typing, instruction text on the receipt. Splits, year change of chart, duplicate file, wrong type, too large, delete with files. Browser: a phone adds a made-up receipt, checks and saves it; offline, then online.
