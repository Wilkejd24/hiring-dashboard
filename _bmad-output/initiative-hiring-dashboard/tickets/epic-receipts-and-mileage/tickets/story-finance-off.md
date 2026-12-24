# Story 21.10: Receipts without Finance

The hiring manager, 2026-12-24: "we aren't going to be suing the ifnance function right now so lets disable it" and "alos for staff it should not show paid back since that is a finance function".

## What it does

- **Finance is in use when at least one active person has finance access.** No new setting and no migration. One function in `src/access/` answers it from the database; pages pass the answer down.
- **While it is not in use, nobody sees anything about finance or being paid back**, admins included:
  - A receipt or trip is only "Not handed in" or "Handed in". Anything marked paid back or done shows as "Handed in". The "Paid back" tab and filter are gone, and "Handed in" holds both.
  - No "waiting for finance", "Finance can see them now", "waiting to be paid back to you", on Home, the lists, the hand-in screen and its earlier hand-ins, Mileage, Spending, messages, and the mileage rate's line in Settings.
  - The walkthrough's steps and practice say the same ("So they're all in one place", not "So you're paid back").
  - Something sent back before Finance was turned off still shows its note and can be handed in again.
- **Nothing is deleted or changed in the data.** When someone gets finance access again, every word and state comes back as it was.
- Undoing a hand-in works as today.
- What handing in does without Finance (a PDF to send, or no handing in) is a separate question the hiring manager is answering. Not part of this story until HQ says so.

## Tests

- With nobody, with someone inactive, and with someone active holding finance access.
- No page a staff member can open holds "paid back" or "finance" while it is not in use; the words are back when it is.
- A finished hand-in shows as handed in, and its money is counted once in Spending, as today.
