# Story: Decline someone and send nothing

Hiring manager, 2027-01-02: "I need a way to decline someone and not send an email to them."

## Today
Nothing forces an email, but there is no way to say "none". The Decline dialog offers "Send the decision message now" or "Add to the decision batch". With the second, the person stays **Not told**: on Home and Today, on the profile ("Tell them the decision."), in the role's count and in the batch, until they are sent a message or a contact is logged.

## Requirements
1. **The Decline dialog** has three choices under "Tell <first name>": "Send the decision message now", "Send it later, with the decision batch", and "**Don't send anything**". Under the third: "No email is sent, and you won't be reminded to tell them." Where the dialog starts today stays as it is ("now" on the profile, later from the list and Review).
2. The same third choice wherever a decline can be made: profile, Review, the list's row menu, the board, an offered move after a vote, and several people at once (one choice for all; today's words "You can send decision messages afterwards" become the choice). Someone with no email address gets the choice too: "Don't remind me to tell them".
3. Someone declined this way is not "Not told" anywhere: Home, Today, the roles' counts, the needs-you line, the decision batch, the prompt after a decline. The reason is still required and still saved.
4. The profile and its history say it plainly: "Declined. No message sent, by choice", with who and when. The role's readout of decision messages leaves them out of both numbers and adds "1 by choice not told" when there are any.
5. **Someone already declined and Not told** can be settled the same way: on the profile's "Tell them the decision." line, and in the decision batch for the ticked people: "Don't send anything", with one confirm step for the batch. No email goes.
6. It can be changed: "Send a message after all" on the profile opens the decision message as today. Once one is sent, or a contact is logged as the decision, they count as told. Reopening the application clears the choice; a new decline asks again.
7. Declined only. Hired, and Withdrew, stay as they are.
8. Only people who may decline can choose it, and it is logged like a decline (ids only, never the reason). Choosing it for someone already declined needs the right to send decision messages, as the batch does.

## How
- One fact on the application: when and by whom "no message" was chosen, counting only for the current decision (at or after `decided_at`), as `data/comms/told.ts` already does for evidence. Keep "told" and "not to be told" as two separate facts: nothing may claim a person was told when they weren't.
- Save it in the same transaction as the decline, never as a second call that could fail alone. Every place that reads "not told" goes through the one rule; find them all first and list them in the PR.
- A decision message already Scheduled or held for that person: refuse the choice and say to cancel it first. A held or scheduled one must never go to someone for whom "nothing" was chosen: check again at release.
- Migration **0101**, additive, with its journal time later than 0100's. Purge, export, "Add to another role" and import: say what each does with it.
- `components/candidate/reason-dialog.tsx` is 278 lines: split by job first, in a commit that changes nothing.

## Tests
Each way of declining with nothing sent (no message row at all); each reader in 3; the batch skips them, also when chosen after the batch page loaded; choosing it for an already declined person; reopening and declining again; a scheduled message in the way; someone without the right; the readout's numbers. One browser test on a phone: decline with nothing, Home no longer lists them, the profile says so, then "Send a message after all".
