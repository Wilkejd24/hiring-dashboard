# Story 17.1: Stage board on the role page

## What

The Candidates tab has a List | Board switch. List is the default; the choice is remembered on the device, per signed-in user. Board has one column per stage of the role, with a count, and compact cards: name, rating, Needs-you chip, last contact. The Showing menu and the Needs-you filter apply to both.

## Moving

- Drag (mouse or trackpad only) or the card's Move menu. Both use the profile's server action, so permission, rules, history and audit are the same.
- A drag forward within the candidate's own setup version moves at once. A drag back opens the existing reason dialog; Cancel puts the card back.
- While dragging, two targets appear for Decline… and Record hire…, which open the existing dialogs.
- Nothing is emailed by a drag.
- A move names the stage the card was in. If someone else moved the candidate first, it is refused and the board shows where they are.
- Ended and archived candidates cannot be moved. Users without `application.move` see the board with no Move control.

## Defaults chosen (change if wanted)

- Decline from the board does not offer to send the decision message in the dialog (the profile does). The candidate shows under "Not told" as after a bulk decline.
- A removed stage that still holds candidates keeps its own column ("name v1").
- On a phone, touch never drags: swipe between columns and use Move.
- Ticking several candidates stays in List.

## Also on this page

The Columns button sits in the toolbar; on a phone, row tick boxes appear after Select.
