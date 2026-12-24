# Story 22.11: Add straight to the plan

Drawings: `ux-comms-rethink-2026-12/add-1-window.jpg` and `add-2-calendar.jpg`. Built: `built-add-*.jpg` beside them.

- For people who handle requests, Add takes the place of New request on This week and the Calendar. New request stays on Requests, and the window links to the form. Staff see no change.
- Two answers are needed: what it is, and where it goes. Each channel starts on its next usual day with room, and says when the weeks before are full. Any other day, and more days, can be chosen; a full week is told but allowed.
- A channel with several places asks which part. All of them together comes first, unless one stands in for another (the featured email), where the usual one does.
- Folded away and optional: what it should say, who it is for, and which published Planning Center event it is for.
- On the Calendar, an empty spot from today on says Add, with its channel and week filled in. It takes the place of Open. A phone has the Add button at the top only.
- It goes on the plan at once, held by whoever added it. Nothing is made in Requests. A design can be started from the item later, and takes along what it should say.
- An event something was added for counts as having a plan. It is told under Happening by its own name. When the event moves in Planning Center, what was added for it follows to the new day. A new run of it starts without them.
- Such an item has no level, so nothing fills or moves its days. Its Edit screen asks for neither level nor date.

Migration 0089: `communication_item.level` may be null, and such an item needs no date; more than one item may be for the same event. Existing items are untouched. No new permission.
