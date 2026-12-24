# Story 22.7: Design on the request

Drawing: `ux-comms-rethink-2026-12/comms-2-request.jpg`. Built: `built-design-*.jpg` beside it.

- The design job on a request has its own card: to send, sent, approval, approved. The brief is filled in from what the asker wrote, with a copy button for each answer. Nothing is sent from the portal.
- Dates count the design team's working days, without holidays, and more of them for a bigger job. Too late gives the earliest honest dates and never blocks.
- A draft can have a link. The asker then sees it and answers one question: are the facts right? Someone who handles requests approves every draft, whether or not the asker has answered.
- Asking for changes clears the draft and the answer about it; the next draft is asked about again.
- Home and the number on the menu tell the asker about a draft to check. Home tells people who handle requests about a draft to approve.
- People who handle requests can add something to make to a request with its yes, or remove it.
- An item on the plan links to its design. An item with no request gets one when design is asked for.

Migration 0084 adds `communication_design_work` and copies every design to its request's job, making a request and a job where there was none. `communication_design` stays as it was and is no longer read; a later release can drop it.

Next: one Requests list in place of To do and My requests, then the calendar.
