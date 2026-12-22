# Story 18.1: Today

Replaces Needs you at `/`. The menu and tab say "Today". Layout and tone follow `ux-today-2026-12/`.

## Sections, in order; an empty one is not shown

1. **Today's interviews**: time, length, person, type, role, who else; Resume (viewer over the page) and Join video, or the phone number or address. "N more this week" opens the rest.
2. **Waiting on you**: only where a person is stuck until someone acts. One row per candidate, most urgent first, own roles first. The button uses the existing dialog or action.
3. **When you have time**: new applicants per role (Review) and people not contacted in 14 days (Catch up).
4. **Your roles**: active, new this week, people per stage; opens the board. Empty stages are hidden on a phone.

With nothing waiting and nothing to do: "You're all caught up. Nothing is waiting on you."

## Later

Hides a row for that user until 5:00 the next morning, church time; something newer on it, or a new kind of item, brings it back. Undo. It changes nothing about the candidate. Table `today_later`: ids, item kind and times only; removed by purge and permanent delete.

## Who sees what

Role limits apply to every item. Interviewers get their interviews, times to answer, scorecards and notes they owe, mentions and roles; no manager items or actions.

## Where each old item went

| Needs you showed | Now |
|---|---|
| Times to answer (interviewer) | Waiting on you: Confirm / Doesn't work |
| New (first stage, no rating or note) | When you have time: one line per role |
| No reply in 14 days | When you have time: one line, Catch up |
| Not told the decision | Waiting on you: per person (Send message), or one line per role for an ended role or more than 3 |
| Confirm interview time | Waiting on you: Confirm / Doesn't work, or See answers for several interviewers |
| Times don't work / time not picked | Waiting on you: Offer other / new times |
| New reply | Waiting on you: the first words, Read and reply |
| Message held / bounced | Waiting on you |
| Step returned | Waiting on you: Read it |
| Next step waiting after a vote | Waiting on you: Move, or Record hire |
| Interviews today and this week | Today's interviews |
| Calendar changes, reconnect | Waiting on you: Tell them / Dismiss, calendar settings |
| Scorecards owed, mentions | Waiting on you |
| Notes to write | Waiting on you, after an interview only (the stage rule stays on the Roles list) |
| Onboarding | Waiting on you when a task is yours; otherwise a line under When you have time |
| Job posts | Take down: Waiting on you. Ending soon: When you have time |
| Email not forwarded | When you have time |

The needs-you chips and filter on the role page, board and candidate page are unchanged.

## Not included

"You're free then" (it would need a Google call to show the page). No time estimates.
