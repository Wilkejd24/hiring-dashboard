# Story 26.1: Turn off access in one press

Drawing: `ux-offboarding-2026-12/5-turning-off-access.jpg`, left. **Migration: no.** Risk: high (access).

Today the button is inside a closed "Deactivate" row, so it takes two presses.

- On an active person's page (Settings, People) the "Deactivate" row becomes a card, "When Robin leaves", always open. Its line: "Turn off portal access. Signs them out everywhere at once. Their work stays, and you can turn it back on." Its button: "Turn off now".
- One press, with no question first. The saved message says it is off and has "Turn it back on".
- On a person whose access is off, the card says "Portal access is off", since when and by whom, with "Turn it back on".
- The words change; what happens does not. It is the same `setUserActive`, with the same checks and events, and the last Portal admin still can't be turned off. "Before you're done" stays as it is.
- On your own page it says "Turn off my access" and asks first, because you could not undo it yourself.
- "Start offboarding" is not drawn yet. It comes with 26.4.

**Tests.** One press signs them out on every device. Turning it back on from the message. The last admin is refused, in words. Someone without `user.manage` is refused.
