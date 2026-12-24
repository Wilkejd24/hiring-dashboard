# Story 22.12: Deadlines in Settings

Drawing: `ux-comms-rethink-2026-12/deadlines-1-settings.jpg`. Built: `built-deadlines-*.jpg` beside it.

- Settings, Communications, Deadlines: how many weeks early staff ask for each kind of request (1 to 12), which busy seasons add a week to designs and videos, and within how many working days a request is answered (1 to 10). For people with manage access; saving is logged.
- It starts on the times already in use, so nothing changes until someone saves.
- The design team's own time stands under each kind and is not a setting. A shorter time gets a warning and can be saved.
- The note on the request form, the suggested days when answering, the short-notice mark on Requests and the answer day all read it.
- A request keeps the deadlines it was sent under, also when it is changed later. One from before this story has none kept and reads the first ones, which must therefore never change in the code.
- When telling has no day of its own, it starts no sooner than the time set for telling people.
- Not touched: the design team's working days behind the dates on a design (`design.ts`).

Migration 0090: `communication_settings.deadlines` and `communication_request.deadlines`, both empty to begin with. No new permission.
