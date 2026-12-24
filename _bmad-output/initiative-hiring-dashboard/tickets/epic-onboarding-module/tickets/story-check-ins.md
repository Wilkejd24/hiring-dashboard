# Story 20.4: Check-ins

Nobody is forgotten after week one. Someone sits down with the new hire at 30, 60 and 90 days, and the hire can say how it is going in one line. Look: "A quick word" and "First 90 days" in `ux-portal-2026-12/staff.jpg`.

## Check-ins at 30, 60 and 90 days
- They are ordinary onboarding tasks, with an owner and a due date. No new kind of task.
- The starter checklist has a 30-day check-in only. Add "60-day check-in" (day 60) and "90-day check-in" (day 90), same owner kind, after the 30-day one.
- Migration **0076** (`when` 1800200000000) adds the two to the saved starter template, only if that template still holds its 30-day check-in and has no task of that title or on that day. It changes no other template and no onboarding already started. Safe to run on an empty database and on one where the template was edited or removed.
- Details on each new task: "Ask what is going well, what is hard, and what they need." No place to write what was said beyond the task note that exists: these are not performance reviews.
- Check that an onboarding with an open 90-day task stays under current hires, and that the hire's page and sign-in still work then. Report what you find; don't lengthen any link's life.

## A quick word
- On the hire's page, one small card, below their next task: a question, a text box (up to 500 characters) and "Send".
  - Before the start date: "How do you feel about starting?"
  - From the start date on: "How is it going so far?"
- Under the box: "Goes to the staff who are helping you start." It must be true: only people who can open this hire's Onboarding page see it.
- After sending: "Thank you. <their answer>" with "Change". Answering is never required, is not a task, does not count in progress and is never reminded about. The staff preview shows the card, unable to send.
- One saved answer per question. Changing it replaces the text and the date. No answer can be added once the onboarding is cancelled or finished.
- Staff side: the "A quick word" card on the person page, each question with its answer and day. No answers: "No answer yet."
- So that it is noticed: a "Needs you" line for the person who runs that hire's onboarding (the same person an unowned task falls to), "<Name> answered: How is it going so far?", which opens the person page. "Mark as read" there clears it; a changed answer brings it back. No email.

## Also in this story
Someone who can see candidates but cannot open Onboarding (an interviewer) can own a task but does not see it on Home. Show them the same Home list as Staff get, without showing anything twice.

## Rules
- The answer is personal: never in logs, audit details, emails or search. Audit records ids only.
- The hire's action is bound to their own application and checked again inside the transaction, like their other tasks. A limited role hides the answer from everyone it hides the hire from. Someone with the Staff level never sees answers.
- Erasing a person erases their answers, and an export includes them. Follow how the welcome note and the hire's details are handled today.

## Tests
Migration on empty, untouched and edited templates; both questions around the start date (church time); change, too long, cancelled, finished, another person's application; limited role; Staff refused; Needs you appears, clears and returns; erase and export; interviewer sees their task once.
