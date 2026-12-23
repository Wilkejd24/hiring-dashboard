# Story 17.3: Quick actions menu and rating in the list

## Menu

A ⋯ button at the end of every list row and board card, always visible: Message, Add note, Schedule interview, Move to stage, View resume, Decline…, then Remove….

- Only what this person may do and what applies (the candidate page's rules; the server checks again).
- Each item opens the candidate page's dialog or viewer over the list; scroll, filters and sort stay.
- Dialog code and data load when the item is chosen. A dialog that needs more than the row has makes one read, the candidate page's own (`application.viewed`, and it counts as opened).
- On the board it replaces the Move button.

## Decline

One person declined from a row, a card or a drag gets the candidate page's Decline dialog: the decision message is offered with permission and an address, off unless chosen, with the 5 minute undo. Bulk decline is unchanged.

## Phone toolbar

Below 760px the filters are one line; the List | Board switch, Select (Done) and + Add are the next.

## Remove…

Asks which is meant:

- "No longer being considered": the Decline dialog. It starts on "Add to the decision batch", so nothing is sent unless someone chooses to send.
- "Added by mistake": Archive, which says it hides the person from every role they applied for, then offers Undo. No permanent delete here.

## Rating

People who may rate click the rating (or the dash) and choose in place; others see text. It shows at once and is put back, with a message, if refused. Sorted by rating, the order holds until the next refresh.

## Not included

The "No reply" chip does not open a message.
