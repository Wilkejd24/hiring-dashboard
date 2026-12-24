# Story 22.7: Design on the request

First drawing: `ux-comms-rethink-2026-12/comms-2-request.jpg`. It had an approval step, which came out (below). Built: `built-design-*.jpg` beside it.

- The design job on a request has its own card with three steps: to send, with the design team, done. The brief is filled in from what the asker wrote, with a copy button for each answer. Nothing is sent from the portal.
- Drafts are looked at, changed and approved with the design team, in their own system. The portal does not ask for it again: whoever has the job, or handles requests, marks it done, with a link to the finished files if they like.
- Optional: ask the asker whether the facts on a draft are right, with a link to it. They get one question, on Home and in the menu count. It holds nothing up. Asking about a newer draft starts afresh.
- Dates count the design team's working days, without holidays, and more of them for a bigger job. Too late gives the earliest honest dates and never blocks. Once sent, it is late only after the day the final is due.
- People who handle requests can add something to make to a request with its yes, or remove it.
- An item on the plan links to its design. An item with no request gets one when design is asked for.

The migration adds `communication_design_work` and copies every design to its request's job, making a request and a job where there was none. One whose draft was back counts as still with the design team; an approved one is done. `communication_design` stays as it was and is no longer read; a later release can drop it.

Next: one Requests list in place of To do and My requests, then the calendar.
